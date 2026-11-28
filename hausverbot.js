const { EmbedBuilder, AttachmentBuilder } = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// HAUSVERBOT
// Jedes Hausverbot = eine Nachricht (mit Bild) im Hausverbot-Kanal. Gespeichert im Footer:
//   diamond-taxi-hausverbot|<id>|<ende-ms | 0 = lebenslang>|<bewerbungssperre: 0 | 1 | discordId>|<a = aktiv | x = abgelaufen>
// Dazu gibt es eine Live-Liste (eine Nachricht, wird alle 15 Min. aktualisiert).
// ======================================================

const PREFIX = "diamond-taxi-hausverbot";
const LISTE_MARKER = "diamond-taxi-hausverbotsliste";
const HEIM = 60 * 60 * 1000;

const DAUER = {
    "24h": { ms: 24 * HEIM, text: "24 Stunden" },
    "48h": { ms: 48 * HEIM, text: "48 Stunden" },
    "woche": { ms: 7 * 24 * HEIM, text: "1 Woche" },
    "monat": { ms: 30 * 24 * HEIM, text: "1 Monat" },
    "lebenslang": { ms: 0, text: "Lebenslang" }
};

function kanalOK() {
    const id = config.hausverbot.kanal;
    return id && id !== "HIER_KANAL_ID_EINTRAGEN";
}

function parse(msg) {

    const f = msg.embeds[0]?.footer?.text || "";
    if (!f.startsWith(PREFIX + "|")) return null;

    const [, id, ende, bs, status] = f.split("|");
    const name = (msg.embeds[0].fields.find(x => x.name === "Name")?.value || "?");

    return { msg, id, ende: Number(ende), bs, status, name };
}

function restText(ende) {

    if (ende === 0) return "♾️ lebenslang";

    const ms = ende - Date.now();
    const std = Math.max(0, Math.ceil(ms / HEIM));

    return `noch **${std} Std.** (bis <t:${Math.floor(ende / 1000)}:f>)`;
}

function istAktiv(e) {
    return e.status === "a" && (e.ende === 0 || e.ende > Date.now());
}

async function holeEintraege(guild) {

    const kanal = await guild.channels.fetch(config.hausverbot.kanal);
    const msgs = await kanal.messages.fetch({ limit: 100 });

    return [...msgs.values()].filter(m => m.author.id === guild.client.user.id).map(parse).filter(Boolean);
}

// Abgelaufene Hausverbote markieren + Live-Liste aktualisieren
async function aktualisiereListe(guild) {

    if (!kanalOK()) return null;

    const kanal = await guild.channels.fetch(config.hausverbot.kanal);
    const msgs = await kanal.messages.fetch({ limit: 100 });
    const eigene = [...msgs.values()].filter(m => m.author.id === guild.client.user.id);

    const eintraege = eigene.map(parse).filter(Boolean);

    for (const e of eintraege) {

        if (e.status === "a" && e.ende !== 0 && e.ende <= Date.now()) {

            e.status = "x";

            const embed = EmbedBuilder.from(e.msg.embeds[0])
                .setTitle(`⌛ Hausverbot abgelaufen – ${e.name}`)
                .setColor(0x95a5a6)
                .setFooter({ text: [PREFIX, e.id, e.ende, e.bs, "x"].join("|") });

            await e.msg.edit({ embeds: [embed] }).catch(() => {});
        }
    }

    const aktiv = eintraege.filter(istAktiv).sort((a, b) => (a.ende || Infinity) - (b.ende || Infinity));

    const zeilen = aktiv.map(e =>
        `🚫 **${e.name}** – ${restText(e.ende)}${e.bs !== "0" ? " · 📵 Bewerbungssperre" : ""}\n└ [Details & Bild](${e.msg.url})`
    );

    const embed = new EmbedBuilder()
        .setTitle("🚫 Aktuelle Hausverbote")
        .setColor(0xe74c3c)
        .setDescription((zeilen.length ? zeilen.join("\n\n") : "Aktuell gibt es keine Hausverbote.").slice(0, 4000))
        .setFooter({ text: LISTE_MARKER })
        .setTimestamp();

    const liste = eigene.find(m => m.embeds[0]?.footer?.text === LISTE_MARKER);

    if (liste) await liste.edit({ embeds: [embed] });
    else await kanal.send({ embeds: [embed] });

    return embed;
}

async function bewerbungsSperre(guild, uid, name) {

    try {
        if (!kanalOK()) return false;

        const gesperrt = (await holeEintraege(guild)).filter(e => istAktiv(e) && e.bs !== "0");

        return gesperrt.some(e =>
            e.bs === uid ||
            (name && e.name.trim().toLowerCase() === name.trim().toLowerCase())
        );
    } catch (error) {
        return false;
    }
}

// /hausverbot
async function ausstellen(interaction) {

    if (!interaction.member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das dürfen nur Mitarbeiter.", ephemeral: true });
    }

    if (!kanalOK()) {
        return interaction.reply({ content: "❌ Kein Hausverbot-Kanal in config.js eingetragen.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const o = interaction.options;
    const name = o.getString("name");
    const d = DAUER[o.getString("dauer")];
    const grund = o.getString("grund");
    const infos = o.getString("infos");
    const bild = o.getAttachment("bild");
    const sperre = o.getBoolean("bewerbungssperre") || false;
    const dcUser = o.getUser("discord");

    const ende = d.ms ? Date.now() + d.ms : 0;
    const id = Date.now().toString(36);
    const bs = sperre ? (dcUser ? dcUser.id : "1") : "0";

    const embed = new EmbedBuilder()
        .setTitle(`🚫 Hausverbot – ${name}`)
        .setColor(0xe74c3c)
        .addFields(
            { name: "Name", value: name, inline: true },
            { name: "Dauer", value: d.text, inline: true },
            { name: "Bis", value: ende ? `<t:${Math.floor(ende / 1000)}:f>` : "♾️ lebenslang", inline: true },
            { name: "Grund", value: grund },
            ...(infos ? [{ name: "Weitere Infos", value: infos }] : []),
            ...(dcUser ? [{ name: "Discord", value: `<@${dcUser.id}>`, inline: true }] : []),
            { name: "Bewerbungssperre", value: sperre ? "📵 Ja" : "Nein", inline: true },
            { name: "Ausgestellt von", value: `<@${interaction.user.id}>`, inline: true }
        )
        .setFooter({ text: [PREFIX, id, ende, bs, "a"].join("|") })
        .setTimestamp();

    const optionen = { embeds: [embed] };

    // Bild neu hochladen, damit der Link nicht abläuft
    if (bild) {
        try {
            const antwort = await fetch(bild.url, { signal: AbortSignal.timeout(20000) });
            const puffer = Buffer.from(await antwort.arrayBuffer());
            const endung = (bild.name.split(".").pop() || "png").toLowerCase();
            const dateiname = `hausverbot-${id}.${endung}`;

            optionen.files = [new AttachmentBuilder(puffer, { name: dateiname })];

            if ((bild.contentType || "").startsWith("image/")) embed.setImage(`attachment://${dateiname}`);
        } catch (error) {
            console.error("Hausverbot-Bild konnte nicht geladen werden:", error.message);
            embed.addFields({ name: "Bild", value: "⚠️ konnte nicht gespeichert werden" });
        }
    }

    const kanal = await interaction.guild.channels.fetch(config.hausverbot.kanal);
    await kanal.send(optionen);

    await aktualisiereListe(interaction.guild).catch(error => syslog.log(interaction.guild, "Hausverbotsliste", error.message));

    return interaction.editReply({
        content: `✅ Hausverbot für **${name}** (${d.text}) wurde eingetragen.` +
            (sperre && !dcUser ? "\nℹ️ Die Bewerbungssperre greift ohne Discord-Account nur über den Namen im Bewerbungsformular." : "")
    });
}

// /hausverbotsliste
async function liste(interaction) {

    if (!kanalOK()) {
        return interaction.reply({ content: "❌ Kein Hausverbot-Kanal in config.js eingetragen.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const embed = await aktualisiereListe(interaction.guild);

    return interaction.editReply({ embeds: [embed] });
}


module.exports = { ausstellen, liste, aktualisiereListe, bewerbungsSperre };
