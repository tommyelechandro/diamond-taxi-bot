const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// ======================================================
// ABMELDE-ARCHIV
// Jede Abmeldung bleibt dauerhaft als eigene Nachricht im Archiv-Kanal erhalten (die Live-Liste
// löscht abgelaufene Einträge). Nach dem Ende gilt eine Schonfrist (Standard 3 Tage):
// In dieser Zeit gilt die Person nicht als inaktiv (z. B. im Wochenbericht), sie wird also nicht einfach gekündigt.
//   Footer: diamond-taxi-abmeldearchiv|<userId>|<vonUnix>|<bisUnix>
// ======================================================

const PREFIX = "diamond-taxi-abmeldearchiv";
const TAG = 86400;

function kanalOK() {
    const id = config.abmeldung && config.abmeldung.archivKanal;
    return id && id !== "HIER_KANAL_ID_EINTRAGEN";
}

function schonfrist() {
    return (config.abmeldung.schonfristTage || 3) * TAG;
}

function status(von, bis, jetzt) {

    if (jetzt < von) return { text: "🔵 Geplant", farbe: 0x3498db };
    if (jetzt < bis) return { text: "🟢 Abgemeldet", farbe: 0x2ecc71 };

    const ende = bis + schonfrist();

    if (jetzt < ende) {
        const tage = Math.max(1, Math.ceil((ende - jetzt) / TAG));
        return { text: `🟡 Schonfrist – noch ${tage} Tag(e) (bis <t:${ende}:d>)`, farbe: 0xf1c40f };
    }

    return { text: "⚪ Beendet", farbe: 0x95a5a6 };
}

function baueEmbed(uid, von, bis, grund, titelName) {

    const st = status(von, bis, Math.floor(Date.now() / 1000));

    return new EmbedBuilder()
        .setTitle(`📋 Abmeldung${titelName ? " – " + titelName : ""}`)
        .setColor(st.farbe)
        .addFields(
            { name: "Mitarbeiter", value: `<@${uid}>`, inline: true },
            { name: "Zeitraum", value: `<t:${von}:d> – <t:${bis}:d>`, inline: true },
            { name: "Status", value: st.text },
            { name: "Grund", value: grund || "–" }
        )
        .setFooter({ text: [PREFIX, uid, von, bis].join("|") })
        .setTimestamp();
}

async function eintragen(guild, e) {

    if (!kanalOK()) return;

    const kanal = await guild.channels.fetch(config.abmeldung.archivKanal);
    const member = guild.members.cache.get(e.id);

    await kanal.send({ embeds: [baueEmbed(e.id, e.vonUnix, e.bisUnix, e.grund, member ? member.displayName : null)] });
}

// Status der Archiv-Einträge aktualisieren (läuft alle 15 Minuten)
async function aktualisiere(guild) {

    if (!kanalOK()) return;

    const kanal = await guild.channels.fetch(config.abmeldung.archivKanal);
    const msgs = await kanal.messages.fetch({ limit: 100 });

    for (const m of msgs.values()) {

        const f = (m.embeds[0]?.footer?.text || "").split("|");
        if (f[0] !== PREFIX || m.author.id !== guild.client.user.id) continue;

        const [, uid, von, bis] = f;
        const alt = m.embeds[0].fields.find(x => x.name === "Status")?.value;
        const st = status(Number(von), Number(bis), Math.floor(Date.now() / 1000));

        if (alt === st.text) continue;

        const grund = m.embeds[0].fields.find(x => x.name === "Grund")?.value;
        const neu = baueEmbed(uid, Number(von), Number(bis), grund, (m.embeds[0].title || "").split(" – ")[1] || null);

        await m.edit({ embeds: [neu] }).catch(() => {});
    }
}

// Wer gilt aktuell als abgemeldet (inkl. Schonfrist)?
async function aktiveIds(guild) {

    const ids = new Set();

    if (!kanalOK()) return ids;

    const kanal = await guild.channels.fetch(config.abmeldung.archivKanal);
    const msgs = await kanal.messages.fetch({ limit: 100 });
    const jetzt = Math.floor(Date.now() / 1000);

    for (const m of msgs.values()) {

        const f = (m.embeds[0]?.footer?.text || "").split("|");
        if (f[0] !== PREFIX) continue;

        const von = Number(f[2]), bis = Number(f[3]);

        if (von <= jetzt && jetzt < bis + schonfrist()) ids.add(f[1]);
    }

    return ids;
}

module.exports = { eintragen, aktualisiere, aktiveIds };
