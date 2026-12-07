const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// ======================================================
// FLUGSCHEIN-LISTE
// Liste aller Mitarbeiter mit ✅ / ❌ im Flugschein-Kanal. /flugschein setzt den Status
// (nur Ausbilder + Leitungsebene). Bei ✅ gibt es die Flugschein-Rolle.
// Neue Mitarbeiter erscheinen automatisch, gekündigte verschwinden.
// Der Status steht in der Liste selbst (Zeilen "<@id> ✅"), es gibt keine Datenbank.
//   Footer: diamond-taxi-flugscheinliste
// ======================================================

const f = config.flugschein;
const MARKER = "diamond-taxi-flugscheinliste";
let laeuft = false;

function istBerechtigt(member) {
    return member.roles.cache.has(config.rollen["Ausbilder"]) ||
        [config.leitungRolle, ...config.leitungsebene].some(id => member.roles.cache.has(id));
}

async function holeListe(guild) {
    const kanal = await guild.channels.fetch(f.kanal);
    const msgs = await kanal.messages.fetch({ limit: 30 });
    const mine = [...msgs.values()]
        .filter(m => m.author.id === guild.client.user.id && m.embeds[0]?.footer?.text?.startsWith(MARKER))
        .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    return { kanal, mine };
}

// Status aus bestehender Liste lesen: uid -> true/false
function lies(mine) {
    const status = new Map();
    for (const m of mine) {
        for (const zeile of (m.embeds[0].description || "").split("\n")) {
            const x = /^<@!?(\d+)>\s*(✅|❌)/.exec(zeile.trim());
            if (x) status.set(x[1], x[2] === "✅");
        }
    }
    return status;
}

async function aktualisiere(guild, aenderung) {

    if (!f || !f.kanal || laeuft) return;
    laeuft = true;

    try {
        const { kanal, mine } = await holeListe(guild);
        const status = lies(mine);

        if (aenderung) status.set(aenderung.uid, aenderung.hat);

        const rolle = guild.roles.cache.get(config.mitarbeiterRolle);
        const mitglieder = rolle ? [...rolle.members.values()].filter(m => !m.user.bot) : [];

        // Reihenfolge wie Teamliste: höchster Rang zuerst
        const rang = m => {
            const i = Object.values(config.rollen).findIndex(id => m.roles.cache.has(id));
            return i < 0 ? 999 : i;
        };
        mitglieder.sort((a, b) => rang(a) - rang(b) || a.displayName.localeCompare(b.displayName));

        const zeilen = mitglieder.map(m => `<@${m.id}> ${status.get(m.id) ? "✅" : "❌"}`);
        const mit = mitglieder.filter(m => status.get(m.id)).length;

        // in Blöcke à max. 3800 Zeichen
        const bloecke = [];
        let akt = "";
        for (const z of zeilen) {
            if (akt.length + z.length + 1 > 3800 && akt) { bloecke.push(akt); akt = ""; }
            akt += (akt ? "\n" : "") + z;
        }
        if (akt) bloecke.push(akt);
        if (!bloecke.length) bloecke.push("Keine Mitarbeiter.");

        const embeds = bloecke.map((b, i) => new EmbedBuilder()
            .setTitle(i === 0 ? `✈️ Flugschein-Liste (${mit}/${mitglieder.length} haben ihn)` : "✈️ Flugschein-Liste (Fortsetzung)")
            .setColor(0x3498db)
            .setDescription(b)
            .setFooter({ text: `${MARKER}|${i}` }));

        // vorhandene Nachrichten aktualisieren, fehlende senden, überzählige löschen
        for (let i = 0; i < embeds.length; i++) {
            if (mine[i]) {
                const alt = JSON.stringify(mine[i].embeds[0].description) + mine[i].embeds[0].title;
                if (alt !== JSON.stringify(embeds[i].data.description) + embeds[i].data.title) await mine[i].edit({ embeds: [embeds[i]] });
            } else {
                await kanal.send({ embeds: [embeds[i]] });
            }
        }
        for (let i = embeds.length; i < mine.length; i++) await mine[i].delete().catch(() => {});

    } catch (error) {
        console.error("Flugschein-Liste fehlgeschlagen:", error.message);
    } finally {
        laeuft = false;
    }
}

// /flugschein
async function handleBefehl(interaction) {

    if (!istBerechtigt(interaction.member)) {
        return interaction.reply({ content: "❌ Das dürfen nur Ausbilder und die Leitungsebene.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const ziel = interaction.options.getUser("mitarbeiter");
    const hat = interaction.options.getString("status") === "ja";
    const member = await interaction.guild.members.fetch(ziel.id).catch(() => null);

    if (!member || !member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.editReply({ content: "❌ Diese Person ist kein Mitarbeiter." });
    }

    try {
        if (hat) await member.roles.add(f.rolle, `Flugschein bestätigt von ${interaction.user.tag}`);
        else await member.roles.remove(f.rolle, `Flugschein entzogen von ${interaction.user.tag}`);
    } catch (error) {
        console.error("Flugschein-Rolle fehlgeschlagen:", error.message);
        await interaction.editReply({ content: "⚠️ Die Rolle konnte nicht vergeben werden (Bot-Rolle muss über der Flugschein-Rolle stehen). Ich trage ihn trotzdem in die Liste ein." });
    }

    laeuft = false;
    await aktualisiere(interaction.guild, { uid: ziel.id, hat });

    return interaction.editReply({ content: `✅ <@${ziel.id}>: Flugschein ${hat ? "✅ vorhanden (Rolle vergeben)" : "❌ nicht vorhanden (Rolle entfernt)"}.` });
}

module.exports = { aktualisiere, handleBefehl };
