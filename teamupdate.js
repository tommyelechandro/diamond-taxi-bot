const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// Team-Updates: In diesen Kanal postet NUR der Bot automatisch
// (Kündigung durch Austritt/Strikes/Abmeldung, Einstellung über das Bewerbungs-Ticket).
async function post(guild, embed) {
    try {
        const id = config.teamUpdatesAutoKanal;
        if (!id || id === "HIER_KANAL_ID_EINTRAGEN") return;
        const kanal = await guild.channels.fetch(id);
        await kanal.send({ embeds: [embed] });
    } catch (error) {
        console.error("Team-Update konnte nicht gepostet werden:", error.message);
    }
}

function kuendigung(guild, uid, name, rang, grund) {
    return post(guild, new EmbedBuilder()
        .setTitle("❌ Kündigung")
        .setColor(0xc0392b)
        .setDescription(
            `<@${uid}> wurde gekündigt.\n\n` +
            (rang ? `**Rang:** ${rang}\n` : "") +
            `**Grund:** ${grund}`)
        .setTimestamp());
}

function einstellung(guild, uid, rang, grund, von) {
    return post(guild, new EmbedBuilder()
        .setTitle("🚕💎 Einstellung")
        .setColor(0x2ecc71)
        .setDescription(
            `<@${uid}> wurde eingestellt.\n\n` +
            (rang ? `**Rang:** ${rang}\n` : "") +
            `**Grund:** ${grund || "Einstellung bestanden"}\n` +
            (von ? `**Eingestellt von:** <@${von}>\n` : "") +
            `\nHerzlich willkommen im Team! 🎉`)
        .setTimestamp());
}

module.exports = { post, kuendigung, einstellung };
