const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle
} = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// AUFTRAGSBUCH
// /auftrag erstellt eine übersichtliche Reservierung im Auftrags-Kanal, markiert die Mitarbeiter
// ("Bitte mit ✅ reagieren, wer fahren möchte") und schreibt eine Kopie ins Auftrags-Log.
//   Footer: diamond-taxi-auftrag|<erstellerId>
// ======================================================

const a = config.auftragsbuch;
const PREFIX = "diamond-taxi-auftrag";

function istLeitung(member) {
    return [config.leitungRolle, ...config.leitungsebene].some(id => member.roles.cache.has(id));
}

function baueEmbed(o, erstellerId, erledigt) {

    const trenner = "━━━━━━━━━━━━━━━━━━━━";

    const beschreibung =
        `**${o.titel}**\n\n` +
        `👤 **Ansprechpartner:** ${o.ansprechpartner}\n` +
        `📞 **Telefonnummer:** ${o.telefon}\n` +
        `${trenner}\n` +
        `🕗 **Uhrzeit:** ${o.uhrzeit}\n` +
        `📍 **Ort:** ${o.ort}\n` +
        `🚘 **Fahrzeuge:** ${o.fahrzeuge}\n` +
        `${trenner}\n` +
        `💰 **Gesamtpreis:** ${o.preis}` +
        (o.info ? `\n\n📝 ${o.info}` : "");

    return new EmbedBuilder()
        .setTitle(erledigt ? `✅ ${o.art.toUpperCase()} – ERLEDIGT` : `🚖 ${o.art.toUpperCase()}`)
        .setColor(erledigt ? 0x95a5a6 : 0xf1c40f)
        .setDescription(beschreibung)
        .addFields({ name: "Eingetragen von", value: `<@${erstellerId}>`, inline: true })
        .setFooter({ text: `${PREFIX}|${erstellerId}` })
        .setTimestamp();
}

function parseEmbed(embed) {

    const d = embed.description || "";
    const hole = label => new RegExp(`\\*\\*${label}:\\*\\* (.+)`).exec(d)?.[1] || "–";

    return {
        art: (embed.title || "").replace(/^[^A-ZÄÖÜa-z]*/, "").split(" – ")[0],
        titel: /^\*\*(.+?)\*\*/.exec(d)?.[1] || "",
        ansprechpartner: hole("Ansprechpartner"), telefon: hole("Telefonnummer"),
        uhrzeit: hole("Uhrzeit"), ort: hole("Ort"), fahrzeuge: hole("Fahrzeuge"), preis: hole("Gesamtpreis"),
        info: /📝 (.+)$/s.exec(d)?.[1] || null
    };
}

async function handleBefehl(interaction) {

    if (!interaction.member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das dürfen nur Mitarbeiter.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const o = interaction.options;

    const auftrag = {
        art: o.getString("art") || "Reservierung",
        titel: o.getString("titel"),
        ansprechpartner: o.getString("ansprechpartner"),
        telefon: o.getString("telefon"),
        uhrzeit: o.getString("uhrzeit"),
        ort: o.getString("ort"),
        fahrzeuge: o.getString("fahrzeuge"),
        preis: o.getString("preis"),
        info: o.getString("info")
    };

    const kanal = await interaction.guild.channels.fetch(a.kanal);

    const msg = await kanal.send({
        content: `<@&${config.mitarbeiterRolle}> Bitte mit ✅ reagieren, wer fahren möchte!`,
        embeds: [baueEmbed(auftrag, interaction.user.id, false)],
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId("ab_done").setLabel("Als erledigt markieren").setEmoji("✅").setStyle(ButtonStyle.Secondary)
        )]
    });

    await msg.react("✅").catch(() => {});

    try {
        const log = await interaction.guild.channels.fetch(a.logKanal);
        await log.send({
            embeds: [baueEmbed(auftrag, interaction.user.id, false).setFooter({ text: `Auftrags-Log · ${msg.url}` })],
            content: `🧾 Neuer Auftrag von <@${interaction.user.id}> → ${msg.url}`
        });
    } catch (error) {
        syslog.log(interaction.guild, "Auftrags-Log fehlgeschlagen", error.message);
    }

    return interaction.editReply({ content: `✅ Auftrag wurde in <#${kanal.id}> gepostet.` });
}

async function handleKomponente(interaction) {

    const ersteller = (interaction.message.embeds[0]?.footer?.text || "").split("|")[1];

    if (interaction.user.id !== ersteller && !istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Nur der Ersteller oder die Leitung kann den Auftrag abschließen.", ephemeral: true });
    }

    const o = parseEmbed(interaction.message.embeds[0]);

    await interaction.update({
        content: "",
        embeds: [baueEmbed(o, ersteller, true)],
        components: []
    });
}

module.exports = { handleBefehl, handleKomponente };
