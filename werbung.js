const path = require("path");
const { EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");
const ALT = require("./werbung_daten.js");
const GEN = require("./werbung_gen.js");

// 150 handgeschriebene + 850 erzeugte = 1000 Anzeigen; Kategorie bestimmt den Button
const ANZEIGEN = [
    ...ALT.map(([titel, text], i) => ({ titel, text, kat: i < 60 ? "bewerbung" : "allgemein" })),
    ...GEN.erzeuge()
];

const KATEGORIEN = {
    bewerbung: { label: "Mitarbeitersuche", emoji: "📝" },
    allgemein: { label: "Allgemeine Werbung", emoji: "🚕" },
    auftrag: { label: "Aufträge & Limousine", emoji: "🎩" },
    event: { label: "Events", emoji: "🎉" },
    kooperation: { label: "Kooperationen", emoji: "🤝" }
};

// Eigene Anzeigen (von Mitarbeitern per Button): als Embed im Speicher-Kanal abgelegt, Footer: diamond-taxi-werbung-eigen|kat|uid
const EIGEN = "diamond-taxi-werbung-eigen";
let eigeneCache = null, eigeneZeit = 0;
const cooldown = new Map();

function speicherKanalId() { return w.speicherKanal || config.systemLogKanal; }

async function ladeEigene(guild) {
    if (eigeneCache && Date.now() - eigeneZeit < 10 * 60 * 1000) return eigeneCache;
    const liste = [];
    try {
        const k = await guild.channels.fetch(speicherKanalId());
        let before;
        for (let i = 0; i < 5; i++) {
            const batch = await k.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
            if (!batch.size) break;
            for (const m of batch.values()) {
                const p = (m.embeds[0]?.footer?.text || "").split("|");
                if (m.author.id === guild.client.user.id && p[0] === EIGEN) {
                    liste.push({ titel: m.embeds[0].title, text: m.embeds[0].description, kat: KATEGORIEN[p[1]] ? p[1] : "allgemein", uid: p[2] });
                }
            }
            before = batch.last().id;
        }
    } catch (error) {
        console.error("Eigene Anzeigen konnten nicht geladen werden:", error.message);
    }
    eigeneCache = liste; eigeneZeit = Date.now();
    return liste;
}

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

async function poste(guild, wunschKat, von) {

    const { kanal, eigene } = await holeLetzte(guild);

    // Zuletzt gepostete Anzeigen nicht wiederholen (bis alle durch sind)
    const benutzt = new Set(eigene.slice(0, 100).map(nummerVon));
    const eig = (await ladeEigene(guild)).filter(e => !wunschKat || e.kat === wunschKat);
    const passend = ANZEIGEN.map((a, i) => ({ ...a, nr: i + 1 })).filter(a => !wunschKat || a.kat === wunschKat);
    const frei = passend.filter(a => !benutzt.has(a.nr));
    const pool = frei.length ? frei : passend;

    // ca. jede 5. Anzeige stammt (falls vorhanden) aus den selbst eingereichten
    let titel, text, kat, nr = null, vonUid = null;
    if (eig.length && (Math.random() < 0.2 || !pool.length)) {
        const e = eig[Math.floor(Math.random() * eig.length)];
        ({ titel, text, kat, uid: vonUid } = e);
    } else {
        const a = pool[Math.floor(Math.random() * pool.length)];
        ({ titel, text, kat, nr } = a);
    }

    const embed = new EmbedBuilder()
        .setTitle(titel)
        .setDescription(text)
        .setColor(0x5dade2)
        .setThumbnail("attachment://logo.png")
        .setFooter({ text: nr ? `Diamond Taxi 💎 · Anzeige #${nr}` : `Diamond Taxi 💎 · Eigene Anzeige${vonUid ? "" : ""}` });

    try {
        await Promise.race([
            kanal.send({ embeds: [embed], components, files: [new AttachmentBuilder(path.join(__dirname, "logo.png"), { name: "logo.png" })] }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Logo-Upload Timeout")), 60000))
        ]);
    } catch (error) {
        console.error("Werbung mit Logo fehlgeschlagen, sende ohne Logo:", error.message);
        await kanal.send({ embeds: [embed.setThumbnail(null)], components });
    }

    return { nr, kat };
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

// /werbung senden (Leitung): Panel mit Buttons posten
async function handleBefehl(interaction) {

    const leitung = [config.leitungRolle, ...config.leitungsebene].some(id => interaction.member.roles.cache.has(id));

    if (!leitung) return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });

    const reihen = [];
    const buttons = Object.entries(KATEGORIEN).map(([k, v]) =>
        new ButtonBuilder().setCustomId(`wb_${k}`).setLabel(v.label).setEmoji(v.emoji).setStyle(ButtonStyle.Primary));
    reihen.push(new ActionRowBuilder().addComponents(buttons));
    reihen.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("wb_eigen").setLabel("Eigene Werbung hinzufügen").setEmoji("✍️").setStyle(ButtonStyle.Success)));

    const embed = new EmbedBuilder()
        .setTitle("📣 Werbung schalten")
        .setColor(0x5dade2)
        .setDescription(
            `Wähle eine Kategorie – der Bot postet sofort eine passende Anzeige in <#${w.kanal}>.\n\n` +
            "📝 **Mitarbeitersuche** · 🚕 **Allgemeine Werbung** · 🎩 **Aufträge & Limousine** · 🎉 **Events** · 🤝 **Kooperationen**\n\n" +
            "✍️ Mit **Eigene Werbung hinzufügen** kannst du selbst eine Anzeige einreichen (Titel max. 50, Text max. 200 Zeichen). Sie wird gespeichert und taucht später immer mal wieder auf."
        );

    await interaction.channel.send({ embeds: [embed], components: reihen });
    return interaction.reply({ content: "✅ Werbe-Panel wurde gesendet.", ephemeral: true });
}

function kategorieAus(text) {
    const t = (text || "").toLowerCase();
    if (/bewerb|mitarbeit|job|suche/.test(t)) return "bewerbung";
    if (/auftrag|limo/.test(t)) return "auftrag";
    if (/event/.test(t)) return "event";
    if (/koop|partner/.test(t)) return "kooperation";
    return "allgemein";
}

// Buttons + Modal des Panels (für alle erlaubt)
async function handleKomponente(interaction) {

    const id = interaction.customId;

    if (interaction.isButton() && id === "wb_eigen") {
        const modal = new ModalBuilder().setCustomId("wb_modal").setTitle("Eigene Werbung")
            .addComponents(
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("titel").setLabel("Titel (max. 50 Zeichen)").setStyle(TextInputStyle.Short).setMaxLength(60).setRequired(true)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("text").setLabel("Beschreibung (max. 200 Zeichen)").setStyle(TextInputStyle.Paragraph).setMaxLength(300).setRequired(true)),
                new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("kat").setLabel("Kategorie").setPlaceholder("Mitarbeitersuche, Allgemein, Aufträge, Events oder Kooperation").setStyle(TextInputStyle.Short).setRequired(false))
            );
        return interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && id === "wb_modal") {
        const titel = interaction.fields.getTextInputValue("titel").trim();
        const text = interaction.fields.getTextInputValue("text").trim();
        const kat = kategorieAus(interaction.fields.getTextInputValue("kat"));

        if (titel.length > 50) return interaction.reply({ content: `❌ Der Titel hat ${titel.length} Zeichen – erlaubt sind maximal 50.`, ephemeral: true });
        if (text.length > 200) return interaction.reply({ content: `❌ Die Beschreibung hat ${text.length} Zeichen – erlaubt sind maximal 200.`, ephemeral: true });
        if (!titel || !text) return interaction.reply({ content: "❌ Titel und Beschreibung dürfen nicht leer sein.", ephemeral: true });

        await interaction.deferReply({ ephemeral: true });

        try {
            const k = await interaction.guild.channels.fetch(speicherKanalId());
            await k.send({ embeds: [new EmbedBuilder().setTitle(titel).setDescription(text).setColor(0x5dade2)
                .setFooter({ text: `${EIGEN}|${kat}|${interaction.user.id}` })] });
            if (eigeneCache) eigeneCache.push({ titel, text, kat, uid: interaction.user.id });
        } catch (error) {
            console.error("Eigene Anzeige konnte nicht gespeichert werden:", error.message);
            return interaction.editReply({ content: "❌ Speichern fehlgeschlagen." });
        }

        const r = await poste(interaction.guild, kat);
        return interaction.editReply({ content: `✅ Deine Anzeige wurde gespeichert (${KATEGORIEN[kat].label}) und wird künftig mit ausgespielt. Gerade wurde eine Anzeige dieser Kategorie in <#${w.kanal}> gepostet.` });
    }

    if (interaction.isButton() && id.startsWith("wb_")) {
        const kat = id.slice(3);
        if (!KATEGORIEN[kat]) return interaction.reply({ content: "❌ Unbekannte Kategorie.", ephemeral: true });

        const letzte = cooldown.get(interaction.user.id) || 0;
        if (Date.now() - letzte < 15000) return interaction.reply({ content: "⏳ Bitte warte kurz, bevor du die nächste Werbung schaltest.", ephemeral: true });
        cooldown.set(interaction.user.id, Date.now());

        await interaction.deferReply({ ephemeral: true });
        await poste(interaction.guild, kat);
        return interaction.editReply({ content: `✅ ${KATEGORIEN[kat].emoji} ${KATEGORIEN[kat].label}: Werbung wurde in <#${w.kanal}> gepostet.` });
    }
}

module.exports = { check, poste, handleBefehl, handleKomponente, anzahl: ANZEIGEN.length };
