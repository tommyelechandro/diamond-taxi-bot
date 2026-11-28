const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle
} = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// AUSBILDER-ZUTEILUNG
// Die Liste ist EINE Nachricht im Ausbilder-Kanal (kein Datenbank-Speicher nötig):
//   Pro Ausbilder ein Feld, erste Erwähnung = Ausbilder, danach die Schüler.
// Regeln:
//   Praktikant bis Diamond Fahrer -> Ausbilder oder Ausbildungsleitung
//   Senior Fahrer und Elite Fahrer -> NUR Ausbildungsleitung
// ======================================================

const LISTE_MARKER = "diamond-taxi-ausbilderliste";
const NUR_AL = ["Senior Fahrer", "Elite Fahrer"];
const AUSBILDBAR = ["Elite Fahrer", "Senior Fahrer", "Diamond Fahrer", "Taxi Fahrer", "Diplomfahrer", "Azubi", "Praktikant"];

function kanalOK() {
    const id = config.ausbilder.kanal;
    return id && id !== "HIER_KANAL_ID_EINTRAGEN";
}

function istLeitung(member) {
    return !!member && [config.leitungRolle, ...config.leitungsebene].some(id => member.roles.cache.has(id));
}

function rangVon(member) {
    return Object.keys(config.rollen).find(name => member.roles.cache.has(config.rollen[name])) || null;
}

function istAL(member) {
    return member.roles.cache.has(config.rollen["Ausbildungsleitung"]);
}

function istAusbilderRolle(member) {
    return istAL(member) || member.roles.cache.has(config.rollen["Ausbilder"]);
}

async function dm(guild, uid, text) {
    try {
        const user = await guild.client.users.fetch(uid);
        await user.send(text);
        return true;
    } catch (error) {
        return false;
    }
}


// ---------- Liste lesen / schreiben ----------

async function holeListe(guild) {

    const kanal = await guild.channels.fetch(config.ausbilder.kanal);
    const msgs = await kanal.messages.fetch({ limit: 50 });
    const msg = [...msgs.values()].find(m => m.author.id === guild.client.user.id && m.embeds[0]?.footer?.text === LISTE_MARKER) || null;

    const ausbilder = [];

    if (msg) {
        for (const f of msg.embeds[0].fields) {
            const ids = [...f.value.matchAll(/<@!?(\d+)>/g)].map(m => m[1]);
            if (ids.length) ausbilder.push({ uid: ids[0], schueler: ids.slice(1) });
        }
    }

    return { kanal, msg, ausbilder };
}

async function speichere(guild, st, neuSenden) {

    await guild.members.fetch();

    const felder = st.ausbilder.slice(0, 25).map(a => {

        const m = guild.members.cache.get(a.uid);
        const al = m ? istAL(m) : false;

        return {
            name: `${al ? "🎓 Ausbildungsleitung" : "👨‍🏫 Ausbilder"} – ${m ? m.displayName : a.uid}`.slice(0, 256),
            value: [`<@${a.uid}>`, ...(a.schueler.length ? a.schueler.map(s => `└ <@${s}>`) : ["└ *keine Schüler*"])].join("\n").slice(0, 1024)
        };
    });

    const embed = new EmbedBuilder()
        .setTitle("🎓 Ausbilder-Zuteilung")
        .setColor(0x1abc9c)
        .setDescription(
            "**Wer darf wen ausbilden?**\n" +
            "• Praktikant bis Diamond Fahrer: Ausbilder oder Ausbildungsleitung\n" +
            "• Senior Fahrer & Elite Fahrer: **nur** die Ausbildungsleitung" +
            (felder.length ? "" : "\n\nNoch keine Ausbilder eingetragen (`/ausbilder eintragen`).")
        )
        .addFields(felder)
        .setFooter({ text: LISTE_MARKER })
        .setTimestamp();

    if (st.msg && !neuSenden) {
        await st.msg.edit({ embeds: [embed] });
    } else {
        if (st.msg) await st.msg.delete().catch(() => {});
        st.msg = await st.kanal.send({ embeds: [embed] });
    }
}


// ---------- Befehle ----------

async function handleBefehl(interaction) {

    if (!istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    if (!kanalOK()) {
        return interaction.reply({ content: "❌ Kein Ausbilder-Kanal in config.js eingetragen.", ephemeral: true });
    }

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();

    await interaction.deferReply({ ephemeral: true });

    const st = await holeListe(guild);

    if (sub === "liste") {
        await speichere(guild, st, true);
        return interaction.editReply({ content: `✅ Liste wurde in <#${config.ausbilder.kanal}> gesendet.` });
    }

    const ziel = interaction.options.getMember("mitarbeiter");
    if (!ziel) return interaction.editReply({ content: "❌ Person nicht auf dem Server gefunden." });

    if (sub === "eintragen") {

        if (!istAusbilderRolle(ziel)) {
            return interaction.editReply({ content: "❌ Die Person hat weder die Rolle Ausbilder noch Ausbildungsleitung." });
        }

        if (st.ausbilder.some(a => a.uid === ziel.id)) {
            return interaction.editReply({ content: "ℹ️ Die Person ist schon eingetragen." });
        }

        st.ausbilder.push({ uid: ziel.id, schueler: [] });
        await speichere(guild, st);

        await dm(guild, ziel.id, "👨‍🏫 Du wurdest als **Ausbilder** bei Diamond Taxi eingetragen. Neue Schüler bekommst du per Nachricht.");

        return interaction.editReply({ content: `✅ <@${ziel.id}> ist jetzt als Ausbilder eingetragen.` });
    }

    if (sub === "entfernen") {

        const a = st.ausbilder.find(x => x.uid === ziel.id);
        if (!a) return interaction.editReply({ content: "ℹ️ Die Person steht nicht in der Liste." });

        st.ausbilder = st.ausbilder.filter(x => x.uid !== ziel.id);
        await speichere(guild, st);

        for (const s of a.schueler) {
            await dm(guild, s, `ℹ️ Dein Ausbilder <@${ziel.id}> wurde aus der Ausbilder-Liste entfernt. Dir wird ein neuer Ausbilder zugeteilt.`);
        }

        return interaction.editReply({
            content: `✅ <@${ziel.id}> entfernt.` + (a.schueler.length ? ` ${a.schueler.length} Schüler sind jetzt ohne Ausbilder – bitte neu zuteilen.` : "")
        });
    }

    if (sub === "zuteilen") {

        const trainerMember = interaction.options.getMember("ausbilder");
        const grund = interaction.options.getString("grund");

        const rang = rangVon(ziel);

        if (!rang || !AUSBILDBAR.includes(rang)) {
            return interaction.editReply({ content: `❌ ${ziel.displayName} (${rang || "kein Rang"}) kann nicht ausgebildet werden.` });
        }

        const trainer = st.ausbilder.find(a => trainerMember && a.uid === trainerMember.id);

        if (!trainer) {
            return interaction.editReply({ content: "❌ Diese Person ist nicht als Ausbilder eingetragen. Erst `/ausbilder eintragen` nutzen." });
        }

        if (NUR_AL.includes(rang) && !istAL(trainerMember)) {
            return interaction.editReply({ content: `❌ ${rang} dürfen **nur von der Ausbildungsleitung** ausgebildet werden.` });
        }

        if (trainer.uid === ziel.id) return interaction.editReply({ content: "❌ Man kann sich nicht selbst ausbilden." });

        const alt = st.ausbilder.find(a => a.schueler.includes(ziel.id));

        if (alt && alt.uid === trainer.uid) {
            return interaction.editReply({ content: "ℹ️ Der Schüler ist diesem Ausbilder schon zugeteilt." });
        }

        if (alt) alt.schueler = alt.schueler.filter(s => s !== ziel.id);
        trainer.schueler.push(ziel.id);

        await speichere(guild, st);

        const zusatz = grund ? `\n**Grund:** ${grund}` : "";

        await dm(guild, ziel.id, alt
            ? `🔄 **Änderung bei deiner Ausbildung**\nDein Ausbilder hat gewechselt: <@${alt.uid}> → **<@${trainer.uid}>**.${zusatz}`
            : `👨‍🏫 **Dir wurde ein Ausbilder zugeteilt**\nDein Ausbilder ist **<@${trainer.uid}>**. Melde dich bei ihm für deine Ausbildung.${zusatz}`);

        await dm(guild, trainer.uid, `🎓 **Neuer Schüler:** <@${ziel.id}> (${rang}) wurde dir zugeteilt.${alt ? `\n(Vorher bei <@${alt.uid}>)` : ""}${zusatz}`);

        if (alt) {
            await dm(guild, alt.uid, `ℹ️ Dein Schüler <@${ziel.id}> wurde ab sofort <@${trainer.uid}> zugeteilt.${zusatz}`);
        }

        return interaction.editReply({ content: `✅ <@${ziel.id}> ist jetzt bei <@${trainer.uid}>. Alle Beteiligten wurden per DM informiert.` });
    }
}


// ---------- Hinweis bei Rang-Änderung (aus /beförderung) ----------

async function rangHinweis(guild, member, rang) {

    try {

        await guild.members.fetch();
        const alle = [...guild.roles.cache.get(config.rollen["Ausbildungsleitung"])?.members.values() || []];

        if (rang === "Diamond Fahrer") {

            await dm(guild, member.id,
                `⭐ Du bist jetzt **Diamond Fahrer** und steht kurz vor dem **Senior Fahrer**.\n` +
                `Ab Senior Fahrer darfst du **nur noch von der Ausbildungsleitung** ausgebildet werden – kein anderer Ausbilder mehr.`);

            for (const al of alle) {
                await dm(guild, al.id,
                    `⭐ **${member.displayName}** ist jetzt Diamond Fahrer und steht kurz vor dem Senior Fahrer. ` +
                    `Ab Senior darf nur noch die Ausbildungsleitung ausbilden.`);
            }
        }

        if (NUR_AL.includes(rang)) {

            const st = await holeListe(guild);
            const t = st.ausbilder.find(a => a.schueler.includes(member.id));

            if (t) {
                const tm = guild.members.cache.get(t.uid);
                if (!tm || !istAL(tm)) {
                    for (const al of alle) {
                        await dm(guild, al.id, `⚠️ **${member.displayName}** ist jetzt ${rang}, wird aber noch von <@${t.uid}> ausgebildet. Bitte per \`/ausbilder zuteilen\` an die Ausbildungsleitung übergeben.`);
                    }
                }
            }
        }

    } catch (error) {
        console.error("Ausbilder-Rang-Hinweis fehlgeschlagen:", error.message);
    }
}


// ---------- Samstag 20 Uhr: Beförderungs-Abfrage per DM ----------

async function wochenAbfrage(guild) {

    if (!kanalOK()) return true;

    const heute = new Date().toDateString();
    const marker = `diamond-taxi-ausbilder-abfrage-${new Date().toISOString().slice(0, 10)}`;

    const st = await holeListe(guild);

    const msgs = await st.kanal.messages.fetch({ limit: 30 });
    if ([...msgs.values()].some(m => m.embeds[0]?.footer?.text === marker)) return true;

    await guild.members.fetch();

    let gesendet = 0;

    for (const a of st.ausbilder) {

        if (a.schueler.length === 0) continue;

        const ok = await dm(guild, a.uid,
            `📋 **Wochenabfrage Ausbildung**\nBitte bewerte jetzt deine Schüler: Macht die Person gute Arbeit und soll **befördert** werden?`);

        if (!ok) continue;

        for (const s of a.schueler) {

            const m = guild.members.cache.get(s);
            if (!m) continue;

            try {
                const user = await guild.client.users.fetch(a.uid);
                await user.send({
                    content: `👤 **${m.displayName}** (${rangVon(m) || "?"}) – Beförderung?`,
                    components: [new ActionRowBuilder().addComponents(
                        new ButtonBuilder().setCustomId(`au_bef|${a.uid}|${s}|ja`).setLabel("Ja, befördern").setEmoji("✅").setStyle(ButtonStyle.Success),
                        new ButtonBuilder().setCustomId(`au_bef|${a.uid}|${s}|nein`).setLabel("Nein, noch nicht").setEmoji("❌").setStyle(ButtonStyle.Secondary)
                    )]
                });
                gesendet++;
            } catch (error) { /* DM zu */ }
        }
    }

    await st.kanal.send({
        embeds: [new EmbedBuilder().setTitle("📨 Wochenabfrage verschickt").setColor(0x95a5a6)
            .setDescription(`${gesendet} Schüler-Bewertungen wurden an Ausbilder / Ausbildungsleitung gesendet.`)
            .setFooter({ text: marker }).setTimestamp()]
    });

    return true;
}

async function handleKomponente(interaction) {

    const [, tid, sid, antwort] = interaction.customId.split("|");

    if (interaction.user.id !== tid) {
        return interaction.reply({ content: "❌ Das ist nicht deine Abfrage.", ephemeral: true });
    }

    const guild = interaction.client.guilds.cache.get(config.serverId);
    const ja = antwort === "ja";

    await interaction.update({
        content: `${interaction.message.content}\n${ja ? "✅ **Antwort: Beförderung – Ja**" : "❌ **Antwort: Keine Beförderung**"}`,
        components: []
    });

    try {
        const kanal = await guild.channels.fetch(config.ausbilder.kanal);

        await kanal.send({
            embeds: [new EmbedBuilder()
                .setTitle(ja ? "✅ Beförderung empfohlen" : "❌ Keine Beförderung")
                .setColor(ja ? 0x2ecc71 : 0xe67e22)
                .setDescription(`<@${tid}> über <@${sid}>:\n${ja ? "**Ja**, die Person macht gute Arbeit und soll befördert werden." : "**Nein**, noch keine Beförderung."}`)
                .setTimestamp()]
        });

        await require("./akten.js").statusEintrag(guild, sid, "hinweis",
            `Wochenbewertung durch Ausbilder <@${tid}>: ${ja ? "**Beförderung empfohlen**" : "keine Beförderung"}.`);
    } catch (error) {
        syslog.log(guild, "Ausbilder-Abfrage", error.message);
    }
}


module.exports = { handleBefehl, rangHinweis, wochenAbfrage, handleKomponente };
