const path = require("path");
const { EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");
const ALT = require("./werbung_daten.js");
const GEN = require("./werbung_gen.js");

// 150 handgeschriebene + 850 erzeugte = 1000 Anzeigen; Kategorie bestimmt den Button
const ANZEIGEN = [
    ...ALT.map(([titel, text], i) => ({ titel, text, kat: i < 60 ? "bewerbung" : "allgemein" })),
    ...GEN.erzeuge()
];

const BUTTONS = {
    bewerbung: { id: "tk_bewerben", label: "Bewerbung", emoji: "📝" },
    auftrag: { id: "tk_open|auftrag", label: "Auftrag erteilen", emoji: "📦" },
    event: { id: "tk_open|event", label: "Event anfragen", emoji: "🎉" },
    kooperation: { id: "tk_open|kooperation", label: "Kooperation anfragen", emoji: "🤝" }
};

// ======================================================
// WERBUNG
// Der Bot postet automatisch Werbe-Anzeigen (1000 verschiedene, mit Kategorie-Button) in den Werbe-Kanal.
// Keine Wiederholung der zuletzt gepostenen Anzeigen. Die Nummer steht im Footer ("Anzeige #12").
// ======================================================

const w = config.werbung;
const FOOTER = /Anzeige #(\d+)/;

function nummerVon(msg) {
    const m = FOOTER.exec(msg.embeds[0]?.footer?.text || "");
    return m ? Number(m[1]) : null;
}

async function holeLetzte(guild) {

    const kanal = await guild.channels.fetch(w.kanal);
    const msgs = await kanal.messages.fetch({ limit: 100 });

    const eigene = [...msgs.values()]
        .filter(m => m.author.id === guild.client.user.id && nummerVon(m) !== null)
        .sort((a, b) => b.createdTimestamp - a.createdTimestamp);

    return { kanal, eigene };
}

async function poste(guild) {

    const { kanal, eigene } = await holeLetzte(guild);

    // Zuletzt gepostete Anzeigen nicht wiederholen (bis alle durch sind)
    const benutzt = new Set(eigene.slice(0, ANZEIGEN.length - 10).map(nummerVon));
    const frei = ANZEIGEN.map((_, i) => i + 1).filter(n => !benutzt.has(n));
    const pool = frei.length ? frei : ANZEIGEN.map((_, i) => i + 1);
    const nr = pool[Math.floor(Math.random() * pool.length)];

    const { titel, text, kat } = ANZEIGEN[nr - 1];
    const b = BUTTONS[kat];
    const components = b ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(b.id).setLabel(b.label).setEmoji(b.emoji).setStyle(ButtonStyle.Success))] : [];

    const embed = new EmbedBuilder()
        .setTitle(titel)
        .setDescription(text)
        .setColor(0x5dade2)
        .setThumbnail("attachment://logo.png")
        .setFooter({ text: `Diamond Taxi 💎 · Anzeige #${nr}` });

    try {
        await Promise.race([
            kanal.send({ embeds: [embed], components, files: [new AttachmentBuilder(path.join(__dirname, "logo.png"), { name: "logo.png" })] }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Logo-Upload Timeout")), 60000))
        ]);
    } catch (error) {
        console.error("Werbung mit Logo fehlgeschlagen, sende ohne Logo:", error.message);
        await kanal.send({ embeds: [embed.setThumbnail(null)], components });
    }

    return nr;
}

// Alle 15 Minuten aufrufen: postet, wenn das Intervall abgelaufen ist (nur zwischen vonStunde und bisStunde)
async function check(guild) {

    if (!w.kanal || w.kanal === "HIER_KANAL_ID_EINTRAGEN") return;

    const jetzt = new Date();
    const stunde = jetzt.getHours();

    if (stunde < w.vonStunde || stunde >= w.bisStunde) return;

    try {
        const { eigene } = await holeLetzte(guild);
        const letzte = eigene[0] ? eigene[0].createdTimestamp : 0;

        // 10 Min. Toleranz, damit der 15-Minuten-Takt das Intervall nicht verschiebt
        if (Date.now() - letzte < w.intervallStunden * 3600 * 1000 - 10 * 60 * 1000) return;

        await poste(guild);
    } catch (error) {
        console.error("Werbung fehlgeschlagen:", error.message);
        syslog.log(guild, "Werbung fehlgeschlagen", error.message);
    }
}

// /werbung senden (Leitung): sofort eine Anzeige posten
async function handleBefehl(interaction) {

    const leitung = [config.leitungRolle, ...config.leitungsebene].some(id => interaction.member.roles.cache.has(id));

    if (!leitung) return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });

    await interaction.deferReply({ ephemeral: true });

    const nr = await poste(interaction.guild);

    return interaction.editReply({ content: `✅ Anzeige #${nr} wurde in <#${w.kanal}> gepostet.` });
}

module.exports = { check, poste, handleBefehl, anzahl: ANZEIGEN.length };
