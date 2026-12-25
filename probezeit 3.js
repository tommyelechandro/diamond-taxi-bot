const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// ======================================================
// PROBEZEIT
// Bei jeder Einstellung: Rolle vergeben + Eintrag im Probezeit-Kanal mit Live-Timer.
// Nach Ablauf: Rolle weg, DM an den Mitarbeiter, Eintrag wird auf "beendet" gesetzt.
// Keine Datenbank: der Eintrag im Kanal ist der Speicher.
//   Footer: diamond-taxi-probezeit|<uid>|<endeMs>|<0 = läuft, 1 = beendet>
// ======================================================

const P = config.probezeit;
const PREFIX = "diamond-taxi-probezeit";
const TAG = 24 * 3600 * 1000;

let eintraege = null;      // { kanalId, msgId, uid, ende, zuletzt }
let geladen = 0;
const erledigt = new Set();   // bereits beendete Probezeiten (Nachrichten-IDs)


function datumZeit(ms) {
    return new Date(ms).toLocaleString("de-DE", {
        timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
    }).replace(",", "") + " Uhr";
}

function restText(ms) {
    const min = Math.max(0, Math.floor(ms / 60000));
    const t = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
    if (t > 0) return `${t}T ${h}h ${m}min`;
    if (h > 0) return `${h}h ${m}min`;
    return `${m}min`;
}

function baueEmbed(uid, von, start, ende, beendet) {
    return new EmbedBuilder()
        .setTitle(beendet ? "✅ Probezeit beendet" : "🕐 Probezeit")
        .setColor(beendet ? 0x95a5a6 : 0xf1c40f)
        .setDescription(
            `**Name:** <@${uid}>\n` +
            `**Eingestellt von:** ${von ? `<@${von}>` : "–"}\n` +
            `**Start:** ${datumZeit(start)}\n` +
            `**Ende:** ${datumZeit(ende)}\n\n` +
            (beendet
                ? "✅ Die Probezeit ist abgelaufen."
                : `⏰ Noch ${restText(ende - Date.now())} (<t:${Math.floor(ende / 1000)}:R>)`))
        .setFooter({ text: `${PREFIX}|${uid}|${ende}|${beendet ? 1 : 0}|${von || 0}|${start}` })
        .setTimestamp(new Date(start));
}


async function starte(guild, uid, vonId) {

    try {
        const start = Date.now();
        const ende = start + P.tage * TAG;

        // Rolle vergeben
        const member = await guild.members.fetch(uid).catch(() => null);
        if (member && P.rolle) {
            await member.roles.add(P.rolle, "Probezeit").catch(error =>
                console.error("Probezeit-Rolle konnte nicht vergeben werden:", error.message));
        }

        const kanal = await guild.channels.fetch(P.kanal);
        const msg = await kanal.send({ embeds: [baueEmbed(uid, vonId, start, ende, false)] });

        if (eintraege) eintraege.push({ kanalId: kanal.id, msgId: msg.id, uid, ende, von: vonId, start, zuletzt: Date.now() });

    } catch (error) {
        console.error("Probezeit konnte nicht gestartet werden:", error.message);
    }
}


async function lade(guild) {

    geladen = Date.now();
    const neu = [];

    try {
        const kanal = await guild.channels.fetch(P.kanal);
        const msgs = await kanal.messages.fetch({ limit: 100 });

        for (const m of msgs.values()) {
            if (m.author.id !== guild.client.user.id) continue;
            const f = (m.embeds[0]?.footer?.text || "").split("|");
            if (f[0] !== PREFIX || f[3] !== "0" || erledigt.has(m.id)) continue;
            neu.push({ kanalId: kanal.id, msgId: m.id, uid: f[1], ende: Number(f[2]), von: f[4] !== "0" ? f[4] : null, start: Number(f[5]) || m.createdTimestamp, zuletzt: 0 });
        }

        eintraege = neu;
    } catch (error) {
        console.error("Probezeiten konnten nicht geladen werden:", error.message);
        if (!eintraege) eintraege = [];
    }
}


// jede Minute: Timer aktualisieren (alle 5 Min.) und abgelaufene Probezeiten beenden
async function tick(guild) {

    if (!eintraege || Date.now() - geladen > 30 * 60 * 1000) await lade(guild);

    const jetzt = Date.now();

    for (const e of [...eintraege]) {

        try {
            const kanal = await guild.channels.fetch(e.kanalId);
            const msg = await kanal.messages.fetch(e.msgId);

            if (e.ende <= jetzt) {

                // ZUERST als erledigt merken, damit nichts mehrfach gesendet wird (auch wenn ein Schritt unten fehlschlägt)
                erledigt.add(e.msgId);
                eintraege = eintraege.filter(x => x !== e);

                const member = await guild.members.fetch(e.uid).catch(() => null);
                const hatteRolle = !!(member && P.rolle && member.roles.cache.has(P.rolle));

                if (hatteRolle) {
                    await member.roles.remove(P.rolle, "Probezeit beendet").catch(error =>
                        console.error("Probezeit-Rolle entfernen fehlgeschlagen:", error.message));

                    // DM nur einmal: nur wenn die Probezeit-Rolle wirklich noch da war
                    await member.send(
                        "🕐 **Deine Probezeit bei Diamond Taxi ist vorbei!**\n" +
                        "Du bist jetzt kein Praktikant mehr in der Probezeit. Bei Fragen wende dich gern an die Leitung. 💎🚕"
                    ).catch(() => {});
                }

                await msg.edit({ embeds: [baueEmbed(e.uid, e.von, e.start, e.ende, true)] }).catch(error =>
                    console.error("Probezeit-Eintrag konnte nicht beendet werden:", error.message));
                continue;
            }

            if (jetzt - e.zuletzt >= 5 * 60 * 1000) {
                e.zuletzt = jetzt;
                await msg.edit({ embeds: [baueEmbed(e.uid, e.von, e.start, e.ende, false)] });
            }

        } catch (error) {
            // Nachricht gelöscht -> Eintrag vergessen
            if (error.code === 10008 || error.code === 10003) eintraege = eintraege.filter(x => x !== e);
            else console.error("Probezeit-Tick fehlgeschlagen:", error.message);
        }
    }
}


// bei Kündigung: laufende Probezeit sauber beenden
async function abbrechen(guild, uid) {
    try {
        if (!eintraege) await lade(guild);
        for (const e of eintraege.filter(x => x.uid === uid)) {
            const kanal = await guild.channels.fetch(e.kanalId);
            const msg = await kanal.messages.fetch(e.msgId);
            await msg.edit({ embeds: [baueEmbed(e.uid, e.von, e.start, e.ende, true).setTitle("⛔ Probezeit abgebrochen").setDescription(`**Name:** <@${uid}>\nDie Probezeit wurde durch eine Kündigung beendet.`)] });
        }
        eintraege = eintraege.filter(x => x.uid !== uid);
    } catch (error) {
        console.error("Probezeit abbrechen fehlgeschlagen:", error.message);
    }
}

module.exports = { starte, tick, abbrechen };
