const path = require("path");
const { EmbedBuilder, AttachmentBuilder } = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// WILLKOMMEN / TSCHÜSS
// Neue Mitglieder bekommen automatisch die Bürger-Rolle + Begrüßung im Kanal "Ankunft".
// Wer den Server verlässt, bekommt eine Verabschiedung im Kanal "Abflug".
// Kanal-IDs: config.willkommen.ankunftKanal / abflugKanal (leer = Kanal mit "ankunft" bzw. "abflug" im Namen)
// ======================================================

function findeKanal(guild, id, suchwort) {

    if (id) {
        const k = guild.channels.cache.get(id);
        if (k) return k;
    }

    return guild.channels.cache.find(c => c.isTextBased() && c.name.toLowerCase().includes(suchwort)) || null;
}

async function senden(kanal, embed, inhalt) {

    const logo = () => new AttachmentBuilder(path.join(__dirname, "logo.png"), { name: "logo.png" });

    try {
        await Promise.race([
            kanal.send({ content: inhalt, embeds: [embed], files: [logo()] }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Logo-Upload Timeout")), 20000))
        ]);
    } catch (error) {
        console.error("Willkommen mit Logo fehlgeschlagen, sende ohne Logo:", error.message);
        await kanal.send({ content: inhalt, embeds: [embed.setImage(null)] });
    }
}

async function beiBeitritt(member) {

    if (member.guild.id !== config.serverId) {
        console.log(`[Willkommen] Ignoriert: Server ${member.guild.id} ist nicht config.serverId (${config.serverId})`);
        return;
    }

    if (member.user.bot) return;

    try {
        await member.roles.add(config.bürgerRolle, "Neues Mitglied");
        console.log(`[Willkommen] Bürger-Rolle vergeben an ${member.user.tag}`);
    } catch (error) {
        console.error("Bürger-Rolle konnte nicht vergeben werden:", error.message);
        syslog.log(member.guild, "Bürger-Rolle nicht vergeben", `${member.user.tag}: ${error.message}\nBot-Rolle muss über der Bürger-Rolle stehen.`);
    }

    try {
        const kanal = findeKanal(member.guild, config.willkommen.ankunftKanal, "ankunft");

        if (!kanal) {
            console.log("[Willkommen] Kein Kanal mit \"ankunft\" im Namen gefunden – bitte ID in config.js eintragen.");
            syslog.log(member.guild, "Willkommen: Ankunft-Kanal nicht gefunden", "Trage die Kanal-ID in config.js unter willkommen.ankunftKanal ein.");
            return;
        }

        const embed = new EmbedBuilder()
            .setTitle("Willkommen beim Diamond Taxi!")
            .setColor(0x5dade2)
            .setDescription(
                `Hallo <@${member.id}>! Herzlich Willkommen im Diamond Taxi Unternehmen. ` +
                `Wenn du dich bewerben willst, ziehe gerne ein Ticket und mach einen Termin aus oder komm persönlich zu uns in die Zentrale.`
            )
            .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
            .setImage("attachment://logo.png");

        await senden(kanal, embed, `<@${member.id}>`);
    } catch (error) {
        console.error("Willkommensnachricht fehlgeschlagen:", error.message);
        syslog.log(member.guild, "Willkommensnachricht fehlgeschlagen", error.message);
    }
}

async function beiAustritt(member) {

    if (member.guild.id !== config.serverId || member.user.bot) return;

    try {
        const kanal = findeKanal(member.guild, config.willkommen.abflugKanal, "abflug");

        if (!kanal) {
            console.log("[Willkommen] Kein Kanal mit \"abflug\" im Namen gefunden – bitte ID in config.js eintragen.");
            return;
        }

        const embed = new EmbedBuilder()
            .setTitle(`Tschüss ${member.user.username}`)
            .setColor(0x5dade2)
            .setDescription(
                `Schade, dass Du uns verlässt <@${member.id}>, dennoch wünscht Dir das Diamond Taxi Team viel Glück in der Zukunft!`
            )
            .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
            .setImage("attachment://logo.png");

        await senden(kanal, embed);
    } catch (error) {
        console.error("Verabschiedung fehlgeschlagen:", error.message);
    }
}

module.exports = { beiBeitritt, beiAustritt };
