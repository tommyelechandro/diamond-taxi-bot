const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// ======================================================
// LAGER-ÜBERWACHUNG
// Liest die Webhook-Logs im Lager-Kanal ("Item entnommen": Spieler / Lager / Item xN)
// und zählt pro Spieler und Tag (Berlin, ab 00:00):
//   Essensboxen (alles was auf "Box" endet): max 5 · Repairkits: max 2 · Medikits: max 2
//   alles andere: max 3 pro Item
// Zu viel -> Leitungsebene wird markiert, die Person bekommt eine DM.
// Keine Datenbank: beim Start werden die heutigen Logs neu eingelesen.
// ======================================================

const L = config.lager;

let tag = null;                    // "YYYY-MM-DD" (Berlin)
let zaehler = new Map();           // "spielerId|klasse" -> Anzahl heute
let alarme = new Map();            // "spielerId|klasse" -> { msgId, kanalId, dm }


function tagKey(ms) {
    return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}

function tagesbeginn() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).getTime();
}

function neuerTag(key) {
    if (tag !== key) {
        tag = key;
        zaehler = new Map();
        alarme = new Map();
    }
}


function feld(embed, name) {
    const f = (embed.fields || []).find(x => x.name.trim().toLowerCase() === name);
    return f ? f.value.trim() : "";
}

// Webhook-Embed auswerten. Rückgabe: { art: "nehmen"|"zurueck", spielerId, spielerName, item, menge } oder null
function parse(msg) {

    const embed = msg.embeds && msg.embeds[0];
    if (!embed) return null;

    const titel = (embed.title || "").toLowerCase();

    let art = null;
    if (titel.includes("entnommen") || titel.includes("entnahme")) art = "nehmen";
    else if (/(eingelagert|eingelegt|hinzugef|abgelegt|zurück|zurueck|eingezahlt|hinterlegt|eingelagt)/.test(titel)) art = "zurueck";
    if (!art) return null;

    const spieler = feld(embed, "spieler");
    const item = feld(embed, "item");
    if (!spieler || !item) return null;

    const sm = /^(.*?)\s*\(ID:\s*(\d+)\)\s*$/i.exec(spieler);
    const spielerName = (sm ? sm[1] : spieler).trim();
    const spielerId = sm ? sm[2] : spielerName.toLowerCase();

    const im = /^(.*?)\s*x\s*(\d+)\s*$/i.exec(item);
    const itemName = (im ? im[1] : item).trim();
    const menge = im ? parseInt(im[2], 10) : 1;

    return { art, spielerId, spielerName, item: itemName, menge };
}

function klasse(itemName) {

    const n = itemName.toLowerCase().replace(/[\s_\-]/g, "");

    if (n.endsWith("box")) return { key: "box", name: "Essensboxen", limit: L.limits.box };
    if (n.includes("repair") || n.includes("reparatur")) return { key: "repair", name: "Repairkits", limit: L.limits.repair };
    if (n.includes("medikit") || n.includes("medkit") || n.includes("medizinkit") || n.includes("verbandskasten")) return { key: "medi", name: "Medikits", limit: L.limits.medi };

    return { key: "item:" + n, name: itemName, limit: L.limits.sonst };
}


function findeMitglied(guild, name) {

    const gesucht = name.trim().toLowerCase();
    if (!gesucht) return null;

    const alle = guild.members.cache;

    return alle.find(m =>
        m.displayName.toLowerCase() === gesucht ||
        m.user.username.toLowerCase() === gesucht ||
        (m.user.globalName || "").toLowerCase() === gesucht
    ) || alle.find(m =>
        m.roles.cache.has(config.mitarbeiterRolle) && m.displayName.toLowerCase().includes(gesucht)
    ) || null;
}


function leitungPing() {
    const ids = [...new Set([...(config.leitungsebene || []), config.leitungRolle].filter(Boolean))];
    return ids.map(id => `<@&${id}>`).join(" ");
}


async function verarbeite(guild, msg, still) {

    const p = parse(msg);
    if (!p) return;

    neuerTag(tagKey(msg.createdTimestamp));

    const k = klasse(p.item);
    const key = `${p.spielerId}|${k.key}`;

    const alt = zaehler.get(key) || 0;
    const neu = p.art === "nehmen" ? alt + p.menge : Math.max(0, alt - p.menge);
    zaehler.set(key, neu);

    const alarm = alarme.get(key);

    // ---- zurückgelegt: Alarm abhaken ----
    if (p.art === "zurueck") {
        if (alarm && alarm.msgId && neu <= k.limit && !still) {
            await alarmBearbeiten(guild, alarm, p, k, neu, true);
        }
        return;
    }

    if (neu <= k.limit) return;

    // ---- zu viel genommen ----
    if (alarm) {
        if (!still && alarm.msgId) await alarmBearbeiten(guild, alarm, p, k, neu, false);
        return;
    }

    const neuerAlarm = { msgId: null, kanalId: null, dm: false };
    alarme.set(key, neuerAlarm);

    if (still) return;   // beim Start nur merken, nichts neu melden

    const mitglied = findeMitglied(guild, p.spielerName);

    try {
        const kanal = await guild.channels.fetch(L.alarmKanal || L.kanal);
        const gesendet = await kanal.send({
            content: leitungPing(),
            embeds: [alarmEmbed(p, k, neu, mitglied, false)]
        });
        neuerAlarm.msgId = gesendet.id;
        neuerAlarm.kanalId = kanal.id;
    } catch (error) {
        console.error("Lager-Alarm konnte nicht gesendet werden:", error.message);
    }

    if (mitglied) {
        try {
            await mitglied.send(
                `📦 **Du hast heute zu viel aus dem Lager genommen!**\n\n` +
                `**${k.name}:** ${neu} genommen, erlaubt sind pro Tag **${k.limit}**.\n\n` +
                `Bitte lege das Zuviel **wieder zurück**. Sonst werden weitere Konsequenzen gezogen.`
            );
            neuerAlarm.dm = true;
        } catch (error) {
            console.error("Lager-DM fehlgeschlagen:", error.message);
        }
    }
}


function alarmEmbed(p, k, anzahl, mitglied, erledigt) {
    return new EmbedBuilder()
        .setTitle(erledigt ? "✅ Lager: wieder im Limit" : "⚠️ Lager: zu viel genommen")
        .setColor(erledigt ? 0x2ecc71 : 0xe74c3c)
        .addFields(
            { name: "Spieler", value: `${mitglied ? `<@${mitglied.id}> · ` : ""}${p.spielerName} (ID: ${p.spielerId})`, inline: false },
            { name: "Gegenstand", value: k.name, inline: true },
            { name: "Heute genommen", value: `**${anzahl}** (erlaubt: ${k.limit})`, inline: true },
            { name: "Zu viel", value: `${Math.max(0, anzahl - k.limit)}`, inline: true },
            { name: "Hinweis", value: mitglied
                ? (erledigt ? "Die Person hat das Zuviel zurückgelegt." : "Die Person hat eine DM bekommen und soll es zurücklegen.")
                : "⚠️ Kein Discord-Mitglied mit diesem Namen gefunden – keine DM möglich." }
        )
        .setTimestamp();
}

async function alarmBearbeiten(guild, alarm, p, k, anzahl, erledigt) {
    try {
        const kanal = await guild.channels.fetch(alarm.kanalId);
        const msg = await kanal.messages.fetch(alarm.msgId);
        await msg.edit({ embeds: [alarmEmbed(p, k, anzahl, findeMitglied(guild, p.spielerName), erledigt)] });
    } catch (error) {
        console.error("Lager-Alarm konnte nicht aktualisiert werden:", error.message);
    }
}


// beim Start: heutige Logs einlesen (ohne Alarm)
async function starte(guild) {

    try {
        neuerTag(tagKey(Date.now()));

        const kanal = await guild.channels.fetch(L.kanal);
        const beginn = tagesbeginn();

        let alle = [];
        let vor;

        for (let i = 0; i < 20; i++) {
            const msgs = await kanal.messages.fetch({ limit: 100, ...(vor ? { before: vor } : {}) });
            if (msgs.size === 0) break;
            alle = alle.concat([...msgs.values()]);
            vor = msgs.last().id;
            if (msgs.last().createdTimestamp < beginn) break;
        }

        alle = alle.filter(m => m.createdTimestamp >= beginn).sort((a, b) => a.createdTimestamp - b.createdTimestamp);

        for (const m of alle) await verarbeite(guild, m, true);

        console.log(`Lager: ${alle.length} heutige Logs eingelesen.`);

    } catch (error) {
        console.error("Lager-Start fehlgeschlagen:", error.message);
    }
}


async function handleNachricht(message) {

    if (!message.guild || message.channelId !== L.kanal) return;
    if (!message.webhookId && !message.author.bot) return;

    await verarbeite(message.guild, message, false);
}

module.exports = { starte, handleNachricht, _test: { parse, klasse } };
