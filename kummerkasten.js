const crypto = require("crypto");
const {
    EmbedBuilder, ChannelType, PermissionFlagsBits, AttachmentBuilder,
    ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle
} = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// KUMMERKASTEN
// Anonymes (oder namentliches) Anliegen an Tommy. Jeder Fall = privater Kanal in der Kummerkasten-Kategorie,
// den nur Tommy sieht. Die Unterhaltung läuft für die Person per DM mit dem Bot.
// Anonym: Die User-ID steht nur verschlüsselt (AES-256-GCM, Schlüssel = Bot-TOKEN) im Kanal-Topic,
// damit der Bot nach einem Neustart weiß, wohin er Tommys Antworten schicken muss.
// ======================================================

const K = config.kummerkasten;
const FARBE = 0x9b59b6;


// ---------- Verschlüsselung der User-ID (nur für anonyme Fälle) ----------

function schluessel() {
    return crypto.createHash("sha256").update(String(process.env.TOKEN || "kein-token")).digest();
}

function verschluessele(text) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", schluessel(), iv);
    const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url");
}

function entschluessele(token) {
    try {
        const b = Buffer.from(token, "base64url");
        const d = crypto.createDecipheriv("aes-256-gcm", schluessel(), b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
    } catch (error) {
        return null;
    }
}


// ---------- Helfer ----------

function holeGuild(client) {
    return client.guilds.cache.get(config.serverId);
}

function istTommy(userId) {
    return userId === K.tommyId;
}

// Gibt { modus, uid } aus dem Topic eines Fall-Kanals zurück
function leseTopic(kanal) {

    const t = kanal?.topic || "";
    if (!t.startsWith("kk|")) return null;

    const [, modus, wert] = t.split("|");
    const uid = modus === "anon" ? entschluessele(wert) : wert;

    return uid ? { modus, uid } : null;
}

function fallKanaele(guild) {
    return guild.channels.cache.filter(c => c.parentId === K.kategorie && (c.topic || "").startsWith("kk|"));
}

function fallVon(guild, uid) {
    return fallKanaele(guild).find(c => leseTopic(c)?.uid === uid) || null;
}

function reihe(...buttons) {
    return new ActionRowBuilder().addComponents(...buttons);
}

function anhaenge(message) {
    const urls = [...message.attachments.values()].map(a => a.url);
    return urls.length ? "\n" + urls.join("\n") : "";
}

function tommyRechte(guild) {

    return [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
            id: K.tommyId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles]
        },
        {
            id: guild.client.user.id,
            allow: [
                PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.AddReactions
            ]
        }
    ];
}


// ---------- /kummerkasten senden ----------

async function senden(interaction) {

    const leitung = [config.leitungRolle, ...config.leitungsebene].some(id => interaction.member.roles.cache.has(id));

    if (!leitung && !istTommy(interaction.user.id)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const embed = new EmbedBuilder()
        .setTitle("💜 Kummerkasten")
        .setColor(FARBE)
        .setDescription(
            "Hier kannst du Tommy etwas mitteilen – **auf Wunsch komplett anonym**.\n\n" +
            "### Wofür ist der Kummerkasten?\n" +
            "• Probleme oder Streit mit Kollegen\n" +
            "• Probleme im **IC** (im Spiel) oder **OC** (außerhalb des Spiels)\n" +
            "• Du brauchst jemanden zum Reden\n" +
            "• Wünsche, Ideen oder Kritik\n\n" +
            "### So funktioniert's\n" +
            "1️⃣ Klicke unten auf den Button – der Bot schreibt dir **privat per DM**.\n" +
            "2️⃣ Wähle, ob du **anonym** schreiben willst oder mit Namen (und ob IC oder OC).\n" +
            "3️⃣ Schreibe dein Anliegen auf.\n" +
            "4️⃣ Es wird an **Tommy** gesendet. Er kann dir antworten – ihr schreibt dann hier im Chat mit dem Bot.\n\n" +
            "🔒 **Anonym:** Tommy sieht nicht, wer du bist. Du siehst immer, dass deine Nachricht an Tommy geht.\n" +
            "📩 Bitte stelle sicher, dass du **DMs von Servermitgliedern** erlaubt hast."
        )
        .setFooter({ text: "Diamond Taxi · Kummerkasten" });

    await interaction.channel.send({
        embeds: [embed],
        components: [reihe(new ButtonBuilder().setCustomId("kk_start").setLabel("Anliegen schreiben").setEmoji("💜").setStyle(ButtonStyle.Primary))]
    });

    return interaction.editReply({ content: "✅ Kummerkasten-Panel wurde in diesen Kanal gesendet." });
}


// ---------- Ablauf ----------

async function startDM(interaction) {

    const guild = interaction.guild;

    if (fallVon(guild, interaction.user.id)) {
        return interaction.reply({
            content: "ℹ️ Du hast schon einen offenen Chat mit Tommy. Schreib einfach dem Bot per DM weiter.",
            ephemeral: true
        });
    }

    const embed = new EmbedBuilder()
        .setTitle("💜 Kummerkasten – Diamond Taxi")
        .setColor(FARBE)
        .setDescription(
            "Schön, dass du dich meldest. Möchtest du **anonym** schreiben oder mit **deinem Namen**?\n\n" +
            "🔒 **Anonym:** Tommy sieht deinen Namen nicht.\n" +
            "👤 **Mit Namen:** Tommy sieht, wer du bist."
        );

    try {
        await interaction.user.send({
            embeds: [embed],
            components: [reihe(
                new ButtonBuilder().setCustomId("kk_anon").setLabel("Anonym").setEmoji("🔒").setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId("kk_name").setLabel("Mit Namen").setEmoji("👤").setStyle(ButtonStyle.Primary)
            )]
        });
    } catch (error) {
        return interaction.reply({
            content: "❌ Ich kann dir keine DM schicken. Erlaube bitte DMs von Servermitgliedern (Servereinstellungen → Privatsphäre) und versuche es nochmal.",
            ephemeral: true
        });
    }

    return interaction.reply({ content: "📩 Ich habe dir eine **private Nachricht** geschickt – schau in deine DMs.", ephemeral: true });
}

function textModal(modus, ico) {

    return new ModalBuilder()
        .setCustomId(`kk_modal|${modus}|${ico}`)
        .setTitle("Dein Anliegen an Tommy")
        .addComponents(new ActionRowBuilder().addComponents(
            new TextInputBuilder()
                .setCustomId("text")
                .setLabel("Was möchtest du Tommy mitteilen?")
                .setStyle(TextInputStyle.Paragraph)
                .setMinLength(5)
                .setMaxLength(3500)
                .setRequired(true)
        ));
}

async function erstelleFall(interaction, modus, ico, text) {

    const client = interaction.client;
    const guild = holeGuild(client);
    const uid = interaction.user.id;

    if (fallVon(guild, uid)) {
        return interaction.reply({ content: "ℹ️ Du hast schon einen offenen Chat. Schreib einfach hier weiter.", ephemeral: true });
    }

    await interaction.deferReply();

    const anonym = modus === "anon";
    const member = await guild.members.fetch(uid).catch(() => null);
    const anzeige = member?.displayName || interaction.user.username;

    const name = anonym
        ? `💬┃anonym-${Math.floor(1000 + Math.random() * 9000)}`
        : `💬┃${anzeige}`.slice(0, 100);

    const kanal = await guild.channels.create({
        name,
        type: ChannelType.GuildText,
        parent: K.kategorie,
        topic: anonym ? `kk|anon|${verschluessele(uid)}` : `kk|name|${uid}`,
        permissionOverwrites: tommyRechte(guild),
        reason: "Kummerkasten"
    });

    const embed = new EmbedBuilder()
        .setTitle("💜 Neues Kummerkasten-Anliegen")
        .setColor(FARBE)
        .addFields(
            { name: "Absender", value: anonym ? "🔒 **Anonym**" : `👤 <@${uid}> (${anzeige})`, inline: true },
            ...(anonym ? [] : [{ name: "Bereich", value: ico === "IC" ? "🎭 IC (im Spiel)" : "🌐 OC (außerhalb)", inline: true }])
        )
        .setDescription(text)
        .setFooter({ text: "kk|intro" })
        .setTimestamp();

    await kanal.send({
        content: `<@${K.tommyId}>`,
        embeds: [embed],
        components: [reihe(new ButtonBuilder().setCustomId("kk_close").setLabel("Fall schließen").setEmoji("🔒").setStyle(ButtonStyle.Danger))]
    });

    await kanal.send(
        "💬 **Antworten:** Schreib einfach hier in den Kanal – der Bot leitet deine Nachricht an die Person weiter" +
        (anonym ? " (sie bleibt anonym)." : ".")
    );

    return interaction.editReply({
        content:
            "✅ **Deine Nachricht wurde an Tommy gesendet.**" +
            (anonym ? "\n🔒 Er sieht nicht, wer du bist." : "") +
            "\n\nWenn Tommy antwortet, bekommst du die Antwort hier. Du kannst jederzeit hier weiterschreiben – dein Text geht dann direkt an Tommy.",
        components: [reihe(new ButtonBuilder().setCustomId("kk_userclose").setLabel("Chat beenden").setEmoji("🔒").setStyle(ButtonStyle.Secondary))]
    });
}


// ---------- Fall schließen ----------

async function holeLogKanal(guild) {

    if (K.logKanal) {
        const k = await guild.channels.fetch(K.logKanal).catch(() => null);
        if (k) return k;
    }

    const vorhanden = guild.channels.cache.find(c => c.parentId === K.kategorie && c.name.toLowerCase().includes("logs"));
    if (vorhanden) return vorhanden;

    return guild.channels.create({
        name: "📁┃kummerkasten-logs",
        type: ChannelType.GuildText,
        parent: K.kategorie,
        permissionOverwrites: tommyRechte(guild),
        reason: "Kummerkasten-Logs"
    });
}

async function baueTranskript(kanal) {

    const alle = [];
    let vor;

    while (true) {
        const b = await kanal.messages.fetch(vor ? { limit: 100, before: vor } : { limit: 100 });
        if (b.size === 0) break;
        const arr = [...b.values()];
        alle.push(...arr);
        vor = arr[arr.length - 1].id;
        if (b.size < 100) break;
    }

    alle.sort((a, b) => a.createdTimestamp - b.createdTimestamp);

    const zeilen = [];

    for (const m of alle) {

        const zeit = new Date(m.createdTimestamp).toLocaleString("de-DE");
        const e = m.embeds[0];

        if (m.author.bot) {
            if (e?.footer?.text === "kk|intro") {
                zeilen.push(`[${zeit}] ERÖFFNUNG (${e.fields.map(f => `${f.name}: ${f.value.replace(/<@\d+>/g, "").trim()}`).join(" | ")}):\n${e.description}`);
            } else if (e?.footer?.text === "kk|user") {
                zeilen.push(`[${zeit}] ${e.author?.name || "Absender"}: ${e.description}`);
            }
            continue;
        }

        zeilen.push(`[${zeit}] Tommy: ${m.content}${m.attachments.size ? " " + [...m.attachments.values()].map(a => a.url).join(" ") : ""}`);
    }

    return zeilen.join("\n\n");
}

async function schliesseFall(guild, kanal, vonText) {

    const info = leseTopic(kanal);
    const anonym = info?.modus === "anon";

    let transkript = "";
    try {
        transkript = await baueTranskript(kanal);
    } catch (error) {
        transkript = "Transkript konnte nicht erstellt werden: " + error.message;
    }

    try {
        const log = await holeLogKanal(guild);

        await log.send({
            embeds: [new EmbedBuilder()
                .setTitle("💜 Kummerkasten – Fall geschlossen")
                .setColor(FARBE)
                .addFields(
                    { name: "Art", value: anonym ? "🔒 Anonym" : (info ? `👤 <@${info.uid}>` : "Unbekannt"), inline: true },
                    { name: "Geschlossen", value: vonText, inline: true }
                )
                .setTimestamp()],
            files: [new AttachmentBuilder(Buffer.from(transkript || "(leer)", "utf8"), { name: `kummerkasten-${Date.now()}.txt` })]
        });
    } catch (error) {
        console.error("Kummerkasten-Log fehlgeschlagen:", error.message);
        syslog.log(guild, "Kummerkasten: Log fehlgeschlagen", error.message);
        return false;     // nicht löschen, wenn das Protokoll nicht gespeichert werden konnte
    }

    if (info) {
        try {
            const user = await guild.client.users.fetch(info.uid);
            await user.send("🔒 Dein Kummerkasten-Chat wurde geschlossen. Falls du wieder etwas auf dem Herzen hast, nutze einfach erneut den Button im Kummerkasten-Kanal. 💜");
        } catch (error) { /* DMs aus */ }
    }

    setTimeout(() => kanal.delete("Kummerkasten-Fall geschlossen").catch(() => {}), 5000);

    return true;
}


// ---------- Komponenten ----------

async function handleKomponente(interaction) {

    const id = interaction.customId;
    const guild = holeGuild(interaction.client);

    // Panel-Button im Server
    if (id === "kk_start") return startDM(interaction);

    // DM: anonym -> direkt Formular
    if (id === "kk_anon") return interaction.showModal(textModal("anon", "-"));

    // DM: mit Namen -> IC/OC fragen
    if (id === "kk_name") {
        return interaction.update({
            embeds: [new EmbedBuilder().setTitle("💜 Kummerkasten – Diamond Taxi").setColor(FARBE)
                .setDescription("Geht es um etwas **IC** (im Spiel) oder **OC** (außerhalb des Spiels)?")],
            components: [reihe(
                new ButtonBuilder().setCustomId("kk_ico|IC").setLabel("IC – im Spiel").setEmoji("🎭").setStyle(ButtonStyle.Primary),
                new ButtonBuilder().setCustomId("kk_ico|OC").setLabel("OC – außerhalb").setEmoji("🌐").setStyle(ButtonStyle.Primary)
            )]
        });
    }

    if (id.startsWith("kk_ico|")) return interaction.showModal(textModal("name", id.split("|")[1]));

    // Formular abgeschickt
    if (id.startsWith("kk_modal|")) {
        const [, modus, ico] = id.split("|");
        return erstelleFall(interaction, modus, ico, interaction.fields.getTextInputValue("text"));
    }

    // Tommy schließt im Kanal
    if (id === "kk_close") {

        const leitung = [config.leitungRolle, ...config.leitungsebene].some(r => interaction.member?.roles.cache.has(r));

        if (!istTommy(interaction.user.id) && !leitung) {
            return interaction.reply({ content: "❌ Das darf nur Tommy.", ephemeral: true });
        }

        await interaction.reply({ content: "🔒 Fall wird gespeichert und geschlossen …" });

        const ok = await schliesseFall(guild, interaction.channel, "von Tommy");

        if (!ok) await interaction.editReply({ content: "❌ Das Protokoll konnte nicht gespeichert werden – Fall bleibt offen (siehe System-Log)." });

        return;
    }

    // Person beendet den Chat per DM
    if (id === "kk_userclose") {

        const kanal = fallVon(guild, interaction.user.id);

        if (!kanal) return interaction.reply({ content: "ℹ️ Der Chat ist schon geschlossen." });

        await interaction.deferUpdate();
        await interaction.message.edit({ components: [] }).catch(() => {});

        await kanal.send("🔒 Die Person hat den Chat beendet.").catch(() => {});

        await schliesseFall(guild, kanal, "von der Person");

        return;
    }
}


// ---------- Nachrichten (Weiterleitung) ----------

async function handleNachricht(message) {

    if (message.author.bot) return false;

    // Nachricht der Person per DM -> in den Fall-Kanal
    if (!message.guild) {

        const guild = holeGuild(message.client);
        if (!guild) return false;

        const kanal = fallVon(guild, message.author.id);
        if (!kanal) return false;

        const info = leseTopic(kanal);
        const anonym = info.modus === "anon";

        const text = (message.content || "") + anhaenge(message);
        if (!text.trim()) return true;

        await kanal.send({
            embeds: [new EmbedBuilder()
                .setColor(FARBE)
                .setAuthor({ name: anonym ? "🔒 Anonym" : `👤 ${message.author.globalName || message.author.username}` })
                .setDescription(text.slice(0, 4000))
                .setFooter({ text: "kk|user" })
                .setTimestamp()]
        });

        await message.react("✅").catch(() => {});

        return true;
    }

    // Tommys Antwort im Fall-Kanal -> per DM an die Person
    if (message.channel.parentId === K.kategorie && (message.channel.topic || "").startsWith("kk|")) {

        const info = leseTopic(message.channel);
        if (!info) return true;

        const text = (message.content || "") + anhaenge(message);
        if (!text.trim()) return true;

        try {
            const user = await message.client.users.fetch(info.uid);
            await user.send(`💬 **Tommy:**\n${text}`.slice(0, 2000));
            await message.react("✅").catch(() => {});
        } catch (error) {
            await message.reply("⚠️ Die Nachricht konnte nicht zugestellt werden (DMs der Person geschlossen?).").catch(() => {});
        }

        return true;
    }

    return false;
}


module.exports = { senden, handleKomponente, handleNachricht, _test: { verschluessele, entschluessele } };
