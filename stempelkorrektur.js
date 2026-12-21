const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    UserSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle
} = require("discord.js");
const config = require("./config.js");

// ======================================================
// STEMPELUHR-KORREKTUR
// /stempeluhr senden -> Panel. Personalleitung / Geschäftsleitung / CEO stellen einen Antrag
// (Stunden oder Minuten hinzufügen / entfernen, Person + Grund Pflicht).
// Alle CEOs bekommen eine DM und müssen genehmigen oder ablehnen.
// Der Antrag steht mit Status im Log-Kanal. Genehmigte Korrekturen zählen in der Woche,
// in der sie genehmigt wurden, wie normale Stunden (Auszahlung, Wochenbericht, Monatsstatistik).
// Keine Datenbank: der Log-Eintrag ist der Speicher.
//   Footer: diamond-taxi-stempelkorrektur|<uid>|<minuten (+/-)>|<0 offen, 1 genehmigt, 2 abgelehnt>|<antragstellerId>|<entscheidungMs>
// ======================================================

const C = config.stempelkorrektur;
const PREFIX = "diamond-taxi-stempelkorrektur";

const ARTEN = {
    ah: { label: "Stunden hinzufügen", emoji: "➕", einheit: "h", vorzeichen: 1, max: 100 },
    rh: { label: "Stunden entfernen", emoji: "➖", einheit: "h", vorzeichen: -1, max: 100 },
    am: { label: "Minuten hinzufügen", emoji: "➕", einheit: "min", vorzeichen: 1, max: 600 },
    rm: { label: "Minuten entfernen", emoji: "➖", einheit: "min", vorzeichen: -1, max: 600 }
};

const zeile = comps => new ActionRowBuilder().addComponents(comps);

function istAntragsteller(member) {
    if (!member) return false;
    return ["CEO", "Geschäftsleitung", "Personalleitung"].some(n => member.roles.cache.has(config.rollen[n]));
}

function istCeo(member) {
    return !!member && member.roles.cache.has(config.rollen["CEO"]);
}

function fmt(minuten) {
    const a = Math.abs(minuten);
    const h = Math.floor(a / 60), m = a % 60;
    const t = h > 0 ? (m > 0 ? `${h}h ${m}min` : `${h}h`) : `${m}min`;
    return (minuten < 0 ? "−" : "+") + t;
}

function ok(id) { return id && id !== "HIER_KANAL_ID_EINTRAGEN"; }

async function kanal(guild, id) {
    if (!ok(id)) return null;
    try { return await guild.channels.fetch(id); } catch { return null; }
}


// ---------- Panel ----------
async function sendePanel(interaction) {

    if (!istAntragsteller(interaction.member)) {
        return interaction.reply({ content: "❌ Das dürfen nur Personalleitung, Geschäftsleitung und CEO.", ephemeral: true });
    }

    const embed = new EmbedBuilder()
        .setTitle("🕒 Stempeluhr-Korrektur")
        .setColor(0x3498db)
        .setDescription(
            "Hier kannst du die **Arbeitszeit einer Person der laufenden Woche** korrigieren.\n\n" +
            "**So geht's:**\n" +
            "1️⃣ Button wählen (Stunden oder Minuten, hinzufügen oder entfernen)\n" +
            "2️⃣ Person auswählen\n" +
            "3️⃣ Menge und **Grund** eintragen\n\n" +
            "Danach bekommen alle **CEOs** eine private Nachricht und müssen den Antrag **genehmigen oder ablehnen**. " +
            "Erst nach der Genehmigung zählt die Zeit wie normale Stunden.\n\n" +
            "📋 Alle Anträge stehen mit Status im Stempeluhr-Log."
        )
        .setFooter({ text: "Nur Personalleitung, Geschäftsleitung und CEO können Anträge stellen." });

    const buttons = zeile([
        new ButtonBuilder().setCustomId("sk_ah").setLabel("Stunden hinzufügen").setEmoji("➕").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("sk_rh").setLabel("Stunden entfernen").setEmoji("➖").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("sk_am").setLabel("Minuten hinzufügen").setEmoji("➕").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("sk_rm").setLabel("Minuten entfernen").setEmoji("➖").setStyle(ButtonStyle.Danger)
    ]);

    await interaction.channel.send({ embeds: [embed], components: [buttons] });
    return interaction.reply({ content: "✅ Panel gesendet.", ephemeral: true });
}


// ---------- Klicks ----------
async function handleKomponente(interaction) {

    const [id, a, b] = interaction.customId.split("|");

    // CEO-Entscheidung (in der DM)
    if (id === "sk_ja" || id === "sk_nein") return entscheide(interaction, id === "sk_ja", a);

    // Schritt 1: Button -> Person wählen
    if (interaction.isButton() && ARTEN[id.slice(3)] && id.startsWith("sk_")) {

        if (!istAntragsteller(interaction.member)) {
            return interaction.reply({ content: "❌ Das dürfen nur Personalleitung, Geschäftsleitung und CEO.", ephemeral: true });
        }

        const art = id.slice(3);

        return interaction.reply({
            content: `${ARTEN[art].emoji} **${ARTEN[art].label}** – wähle zuerst die Person:`,
            components: [zeile([new UserSelectMenuBuilder().setCustomId(`sk_user|${art}`).setPlaceholder("Person auswählen").setMinValues(1).setMaxValues(1)])],
            ephemeral: true
        });
    }

    // Schritt 2: Person gewählt -> Menge + Grund
    if (interaction.isUserSelectMenu() && id === "sk_user") {

        if (!istAntragsteller(interaction.member)) {
            return interaction.reply({ content: "❌ Keine Berechtigung.", ephemeral: true });
        }

        const art = ARTEN[a];
        const uid = interaction.values[0];

        if (uid === interaction.user.id) {
            return interaction.update({ content: "❌ Du kannst die Zeit nicht für dich selbst beantragen.", components: [] });
        }

        const modal = new ModalBuilder()
            .setCustomId(`sk_modal|${a}|${uid}`)
            .setTitle(art.label.slice(0, 45))
            .addComponents(
                zeile([new TextInputBuilder().setCustomId("menge").setLabel(art.einheit === "h" ? "Stunden (ganze Zahl)" : "Minuten (ganze Zahl)")
                    .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(4)
                    .setPlaceholder(art.einheit === "h" ? "z. B. 2" : "z. B. 45")]),
                zeile([new TextInputBuilder().setCustomId("grund").setLabel("Grund (Pflicht)")
                    .setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(5).setMaxLength(300)
                    .setPlaceholder("Warum muss die Zeit korrigiert werden?")])
            );

        return interaction.showModal(modal);
    }

    // Schritt 3: Antrag absenden
    if (interaction.isModalSubmit() && id === "sk_modal") return erstelleAntrag(interaction, a, b);
}


async function erstelleAntrag(interaction, artKey, uid) {

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const art = ARTEN[artKey];

    if (!art || !istAntragsteller(interaction.member)) {
        return interaction.editReply("❌ Keine Berechtigung.");
    }

    const mengeText = interaction.fields.getTextInputValue("menge").trim();
    const grund = interaction.fields.getTextInputValue("grund").trim();

    if (!/^\d+$/.test(mengeText)) return interaction.editReply("❌ Bitte gib eine ganze Zahl ohne Komma ein.");

    const menge = parseInt(mengeText, 10);
    if (menge < 1 || menge > art.max) return interaction.editReply(`❌ Erlaubt sind 1 bis ${art.max} ${art.einheit === "h" ? "Stunden" : "Minuten"}.`);

    const minuten = art.vorzeichen * menge * (art.einheit === "h" ? 60 : 1);

    const member = await guild.members.fetch(uid).catch(() => null);
    if (!member || member.user.bot || !member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.editReply("❌ Die Person ist kein Mitarbeiter.");
    }

    const logKanal = await kanal(guild, C.logKanal);
    if (!logKanal) return interaction.editReply("❌ Der Stempeluhr-Log-Kanal wurde nicht gefunden.");

    const embed = new EmbedBuilder()
        .setTitle("🕒 Stempeluhr-Korrektur")
        .setColor(0xf1c40f)
        .addFields(
            { name: "Mitarbeiter", value: `<@${uid}>`, inline: true },
            { name: "Änderung", value: `**${fmt(minuten)}**`, inline: true },
            { name: "Antrag von", value: `<@${interaction.user.id}>`, inline: true },
            { name: "Grund", value: grund.slice(0, 1000) },
            { name: "Status", value: "⏳ In Bearbeitung – wartet auf die Bestätigung eines CEOs" }
        )
        .setFooter({ text: `${PREFIX}|${uid}|${minuten}|0|${interaction.user.id}|0` })
        .setTimestamp();

    const logMsg = await logKanal.send({ embeds: [embed] });

    // DM an alle CEOs
    await guild.members.fetch().catch(() => {});
    const ceoRolle = guild.roles.cache.get(config.rollen["CEO"]);
    const ceos = ceoRolle ? [...ceoRolle.members.values()].filter(m => !m.user.bot && m.id !== interaction.user.id) : [];

    let zugestellt = 0;
    for (const ceo of ceos) {
        try {
            await ceo.send({
                content: "🕒 **Neuer Antrag auf Stempeluhr-Korrektur – bitte prüfen**",
                embeds: [EmbedBuilder.from(embed).addFields({ name: "Log-Eintrag", value: logMsg.url })],
                components: [zeile([
                    new ButtonBuilder().setCustomId(`sk_ja|${logMsg.id}`).setLabel("Genehmigen").setEmoji("✅").setStyle(ButtonStyle.Success),
                    new ButtonBuilder().setCustomId(`sk_nein|${logMsg.id}`).setLabel("Ablehnen").setEmoji("❌").setStyle(ButtonStyle.Danger)
                ])]
            });
            zugestellt++;
        } catch (error) {
            console.error(`Stempeluhr-DM an ${ceo.id} fehlgeschlagen:`, error.message);
        }
    }

    await systemLog(guild, new EmbedBuilder()
        .setTitle("🕒 Stempeluhr-Antrag gestellt")
        .setColor(0xf1c40f)
        .setDescription(`<@${interaction.user.id}> beantragt **${fmt(minuten)}** für <@${uid}>.\n**Grund:** ${grund.slice(0, 500)}\n[Zum Antrag](${logMsg.url})`)
        .setTimestamp());

    if (zugestellt === 0) {
        await logMsg.reply("⚠️ Es konnte keinem CEO eine DM zugestellt werden. Bitte einen CEO direkt informieren.").catch(() => {});
        return interaction.editReply(`⚠️ Der Antrag steht im Log, aber keinem CEO konnte eine DM zugestellt werden. Bitte informiere einen CEO direkt.`);
    }

    return interaction.editReply(`✅ Antrag für <@${uid}> (**${fmt(minuten)}**) gestellt. ${zugestellt} CEO(s) wurden per DM informiert.`);
}


async function entscheide(interaction, genehmigt, logMsgId) {

    const guild = interaction.client.guilds.cache.get(config.serverId);
    if (!guild) return interaction.reply({ content: "❌ Server nicht gefunden.", ephemeral: true });

    const member = await guild.members.fetch(interaction.user.id).catch(() => null);
    if (!istCeo(member)) {
        return interaction.reply({ content: "❌ Nur CEOs können Anträge entscheiden.", ephemeral: true });
    }

    const logKanal = await kanal(guild, C.logKanal);
    const logMsg = logKanal ? await logKanal.messages.fetch(logMsgId).catch(() => null) : null;
    if (!logMsg) return interaction.update({ content: "❌ Der Antrag wurde nicht mehr gefunden.", components: [] });

    const f = (logMsg.embeds[0]?.footer?.text || "").split("|");
    if (f[0] !== PREFIX) return interaction.update({ content: "❌ Ungültiger Antrag.", components: [] });

    const [, uid, minutenText, status, vonId] = f;

    if (status !== "0") {
        const wer = logMsg.embeds[0].fields.find(x => x.name === "Status")?.value || "bereits entschieden";
        return interaction.update({ content: `ℹ️ Dieser Antrag wurde schon entschieden.\n${wer}`, components: [] });
    }

    if (vonId === interaction.user.id) {
        return interaction.reply({ content: "❌ Du kannst deinen eigenen Antrag nicht entscheiden.", ephemeral: true });
    }

    const jetzt = Date.now();
    const statusText = genehmigt
        ? `✅ **Genehmigt** von <@${interaction.user.id}> (<t:${Math.floor(jetzt / 1000)}:f>)`
        : `❌ **Abgelehnt** von <@${interaction.user.id}> (<t:${Math.floor(jetzt / 1000)}:f>)`;

    const neu = EmbedBuilder.from(logMsg.embeds[0])
        .setColor(genehmigt ? 0x2ecc71 : 0xe74c3c)
        .setFooter({ text: `${PREFIX}|${uid}|${minutenText}|${genehmigt ? 1 : 2}|${vonId}|${jetzt}` });

    neu.setFields(logMsg.embeds[0].fields.map(x => x.name === "Status" ? { name: "Status", value: statusText } : x));

    await logMsg.edit({ embeds: [neu] });

    await interaction.update({
        content: genehmigt ? "✅ Du hast den Antrag **genehmigt**." : "❌ Du hast den Antrag **abgelehnt**.",
        embeds: [neu],
        components: []
    });

    // Antragsteller informieren
    try {
        const antragsteller = await interaction.client.users.fetch(vonId);
        await antragsteller.send({
            content: genehmigt
                ? "✅ Dein Stempeluhr-Antrag wurde **genehmigt**."
                : "❌ Dein Stempeluhr-Antrag wurde **abgelehnt**.",
            embeds: [neu]
        });
    } catch (error) {
        // DMs aus
    }

    await systemLog(guild, new EmbedBuilder()
        .setTitle(genehmigt ? "✅ Stempeluhr-Antrag genehmigt" : "❌ Stempeluhr-Antrag abgelehnt")
        .setColor(genehmigt ? 0x2ecc71 : 0xe74c3c)
        .setDescription(
            `Antrag von <@${vonId}> für <@${uid}>: **${fmt(Number(minutenText))}**\n` +
            `${genehmigt ? "Genehmigt" : "Abgelehnt"} von <@${interaction.user.id}>\n[Zum Antrag](${logMsg.url})`)
        .setTimestamp());
}


async function systemLog(guild, embed) {
    try {
        const k = await kanal(guild, C.systemLog);
        if (k) await k.send({ embeds: [embed] });
    } catch (error) {
        console.error("Stempeluhr-Systemlog fehlgeschlagen:", error.message);
    }
}


// ---------- Auswertung: genehmigte Korrekturen im Zeitraum (nach Genehmigungszeitpunkt) ----------
// Rückgabe: { uid: minuten (+/-) }
async function minutenImZeitraum(guild, vonMs, bisMs) {

    const ergebnis = {};

    try {
        const k = await kanal(guild, C.logKanal);
        if (!k) return ergebnis;

        let msgs = await k.messages.fetch({ limit: 100 });
        let alle = [...msgs.values()];

        // etwas weiter zurück, falls ein Antrag früher gestellt, aber erst jetzt genehmigt wurde
        for (let i = 0; i < 4 && msgs.size === 100; i++) {
            msgs = await k.messages.fetch({ limit: 100, before: alle[alle.length - 1].id });
            alle = alle.concat([...msgs.values()]);
        }

        for (const m of alle) {
            if (m.author.id !== guild.client.user.id) continue;
            const f = (m.embeds[0]?.footer?.text || "").split("|");
            if (f[0] !== PREFIX || f[3] !== "1") continue;
            const t = Number(f[5]);
            if (!(t >= vonMs && t < bisMs)) continue;
            ergebnis[f[1]] = (ergebnis[f[1]] || 0) + Number(f[2]);
        }
    } catch (error) {
        console.error("Stempeluhr-Korrekturen konnten nicht gelesen werden:", error.message);
    }

    return ergebnis;
}

module.exports = { sendePanel, handleKomponente, minutenImZeitraum };
