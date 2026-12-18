const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");

// Team-Updates: Einstellungen und Kündigungen werden immer auch in den Team-Update-Kanal gepostet.
async function post(guild, embed) {
    try {
        if (!config.teamUpdateKanal || config.teamUpdateKanal === "HIER_KANAL_ID_EINTRAGEN") return;
        const kanal = await guild.channels.fetch(config.teamUpdateKanal);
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
            `**Name:** <@${uid}>${name ? ` (${name})` : ""}\n` +
            (rang ? `**Rang:** ${rang}\n` : "") +
            `**Grund:** ${grund}`)
        .setTimestamp());
}

function einstellung(guild, uid, rang, grund, von) {
    return post(guild, new EmbedBuilder()
        .setTitle("🚕💎 Einstellung")
        .setColor(0x2ecc71)
        .setDescription(
            `**Name:** <@${uid}>\n**Rang:** ${rang}\n` +
            (grund ? `**Grund:** ${grund}\n` : "") +
            (von ? `**Eingestellt von:** <@${von}>` : ""))
        .setTimestamp());
}

module.exports = { post, kuendigung, einstellung };
