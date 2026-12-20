const {
    EmbedBuilder, ChannelType, PermissionFlagsBits,
    ActionRowBuilder, ButtonBuilder, ButtonStyle,
    StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle
} = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// PERSONALAKTEN
// Pro Mitarbeiter ein privater Kanal (nur Leitungsebene) in der Kategorie "Personalakten".
// Gespeichert wird alles als Embeds im Kanal (keine Datenbank):
//   Kanal-Topic:  akte|<userId>
//   Embed-Footer: diamond-taxi-akte|<typ>|<timestamp>|<weitere Werte ...>
// Typen: ein, bef, deg, kue, eintrag, sank, woche, zahlung, abm, hinweis, stat
// ======================================================

const A = config.akten;
const PREFIX = "diamond-taxi-akte";
const MARKER_START = "diamond-taxi-akten-start";

const TYPEN = {
    ein: { titel: "🟢 Einstellung", farbe: 0x2ecc71 },
    bef: { titel: "⬆️ Beförderung", farbe: 0x3498db },
    deg: { titel: "⬇️ Degradierung", farbe: 0xe67e22 },
    kue: { titel: "❌ Kündigung", farbe: 0xc0392b },
    eintrag: { titel: "📝 Eintrag der Leitung", farbe: 0xf1c40f },
    sank: { titel: "⚖️ Sanktion", farbe: 0xe67e22 },
    woche: { titel: "📅 Wochen-Auszahlung", farbe: 0x1abc9c },
    zahlung: { titel: "💸 Zahlung", farbe: 0x2ecc71 },
    abm: { titel: "🏖️ Abmeldung", farbe: 0x95a5a6 },
    hinweis: { titel: "ℹ️ Hinweis", farbe: 0x95a5a6 },
    stat: { titel: "📊 Bisherige Arbeitszeit", farbe: 0x95a5a6 }
};


// ---------- Helfer ----------

const formatBetrag = z => (Number(z) || 0).toLocaleString("de-DE") + " $";
const datum = ts => `<t:${Math.floor(ts / 1000)}:d>`;
const wait = ms => new Promise(r => setTimeout(r, ms));

function zeit(min) {
    return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
}

function leitungsRollen() {
    return [...new Set([config.leitungRolle, ...config.leitungsebene])].filter(Boolean);
}

function istLeitung(member) {
    return !!member && leitungsRollen().some(id => member.roles.cache.has(id));
}

function kategorienIds() {
    return [A.kategorie, A.geschlossen];
}

function findeAkte(guild, uid) {
    return guild.channels.cache.find(c =>
        kategorienIds().includes(c.parentId) && c.topic === `akte|${uid}`
    ) || null;
}

async function holeAlle(kanal, max = 20000) {

    const alle = [];
    let vor;

    while (alle.length < max) {

        const batch = await kanal.messages.fetch(vor ? { limit: 100, before: vor } : { limit: 100 });
        if (batch.size === 0) break;

        const arr = [...batch.values()];
        alle.push(...arr);
        vor = arr[arr.length - 1].id;

        if (batch.size < 100) break;
    }

    return alle;
}

function parse(msg) {

    const f = msg.embeds[0]?.footer?.text || "";
    if (!f.startsWith(PREFIX + "|")) return null;

    const p = f.split("|");
    return { msg, typ: p[1], ts: Number(p[2]) || msg.createdTimestamp, p: p.slice(3), embed: msg.embeds[0] };
}

async function holeEintraege(kanal) {
    const msgs = await holeAlle(kanal);
    return msgs.map(parse).filter(Boolean).sort((a, b) => a.msg.createdTimestamp - b.msg.createdTimestamp);
}

async function post(kanal, typ, ts, extra, text, felder, titel) {

    const t = TYPEN[typ];

    const embed = new EmbedBuilder()
        .setTitle(titel || t.titel)
        .setColor(t.farbe)
        .setDescription((text || "").slice(0, 4000) || "​")
        .setFooter({ text: [PREFIX, typ, ts, ...extra].join("|") })
        .setTimestamp(new Date(ts));

    if (felder && felder.length) embed.addFields(felder);

    return kanal.send({ embeds: [embed] });
}

async function sicher(guild, name, fn) {
    try {
        return await fn();
    } catch (error) {
        console.error(`Personalakte (${name}) fehlgeschlagen:`, error.message);
        syslog.log(guild, `Personalakte: ${name} fehlgeschlagen`, error.stack || error.message);
        return null;
    }
}


// ---------- Akte anlegen / schließen ----------

async function erstelleKanal(guild, member) {

    const rechte = [
        { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
            id: guild.client.user.id,
            allow: [
                PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.EmbedLinks,
                PermissionFlagsBits.ManageChannels, PermissionFlagsBits.AddReactions
            ]
        }
    ];

    for (const id of leitungsRollen()) {
        if (!guild.roles.cache.has(id)) continue;
        rechte.push({
            id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
        });
    }

    return guild.channels.create({
        name: `🎫┃${member.displayName}`.slice(0, 100),
        type: ChannelType.GuildText,
        parent: A.kategorie,
        topic: `akte|${member.id}`,
        permissionOverwrites: rechte,
        reason: "Personalakte"
    });
}

// Gibt { kanal, neu } zurück. neu = true, wenn gerade erst erstellt.
async function sichereAkte(guild, member, rang, ts) {

    let kanal = findeAkte(guild, member.id);

    if (kanal) {

        if (kanal.parentId === A.geschlossen) {
            await kanal.setParent(A.kategorie, { lockPermissions: false });
            await kanal.setName(`🎫┃${member.displayName}`.slice(0, 100)).catch(() => {});
            return { kanal, neu: false, wieder: true };
        }

        return { kanal, neu: false };
    }

    kanal = await erstelleKanal(guild, member);

    const info = await kanal.send({
        embeds: [
            new EmbedBuilder()
                .setTitle(`📁 Personalakte – ${member.displayName}`)
                .setColor(0x1abc9c)
                .addFields(
                    { name: "Mitarbeiter", value: `<@${member.id}>`, inline: true },
                    { name: "Eingestellt", value: datum(ts), inline: true },
                    { name: "Rang bei Anlage", value: rang || "–", inline: true }
                )
                .setFooter({ text: `${PREFIX}|info|${ts}` })
        ]
    });

    await info.pin().catch(() => {});

    return { kanal, neu: true };
}

// Wird bei Einstellung aufgerufen (/einstellung und "Einstellen"-Button im Ticket)
async function legeAn(guild, member, { rang, grund, von } = {}) {

    return sicher(guild, "Anlegen", async () => {

        const ts = Date.now();
        const r = await sichereAkte(guild, member, rang, ts);

        const text =
            `Eingestellt als **${rang || "?"}**` + (von ? ` von <@${von}>` : "") + `.` +
            (grund ? `\n**Grund:** ${grund}` : "");

        await post(r.kanal, r.wieder ? "ein" : "ein", ts, [], r.wieder ? `Wieder eingestellt. ${text}` : text,
            null, r.wieder ? "🔁 Wiedereinstellung" : null);

        return r.kanal;
    });
}

async function statusEintrag(guild, uid, typ, text) {

    return sicher(guild, "Status-Eintrag", async () => {
        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;
        return post(kanal, typ, Date.now(), [], text);
    });
}


// ---------- Abmeldung mit Live-Timer ----------

function restZeit(sek) {
    const min = Math.max(0, Math.floor(sek / 60));
    const t = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
    if (t > 0) return `${t}T ${h}h ${m}min`;
    if (h > 0) return `${h}h ${m}min`;
    return `${m}min`;
}

function abmeldeTimerText(vonUnix, bisUnix, jetztUnix) {
    if (jetztUnix >= bisUnix) return "✅ Wieder da – die Abmeldung ist beendet";
    if (jetztUnix < vonUnix) return `⏰ Abmeldung beginnt <t:${vonUnix}:R>`;
    return `⏰ in ${restZeit(bisUnix - jetztUnix)} wieder da`;
}

async function abmeldeEintrag(guild, uid, vonUnix, bisUnix, grund) {

    return sicher(guild, "Abmeldung", async () => {
        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        return post(kanal, "abm", Date.now(), [bisUnix],
            `Abgemeldet von <t:${vonUnix}:d> bis <t:${bisUnix}:d>.\n**Grund:** ${grund || "–"}`,
            [{ name: "⏰ Wieder da", value: abmeldeTimerText(vonUnix, bisUnix, Math.floor(Date.now() / 1000)) }]);
    });
}

// Timer in der Akte aktualisieren (beendet = true -> "Wieder da")
async function setzeAbmeldeTimer(guild, uid, bisUnix) {

    return sicher(guild, "Abmelde-Timer", async () => {
        const kanal = findeAkte(guild, uid);
        if (!kanal) return false;

        const msgs = await kanal.messages.fetch({ limit: 40 });
        const jetzt = Math.floor(Date.now() / 1000);

        for (const m of msgs.values()) {
            const e = parse(m);
            if (!e || e.typ !== "abm" || String(e.p[0]) !== String(bisUnix)) continue;

            const beschr = e.embed.description || "";
            const vm = /<t:(\d+):d> bis/.exec(beschr);
            const von = vm ? Number(vm[1]) : 0;

            const neu = abmeldeTimerText(von, bisUnix, jetzt);
            const alt = e.embed.fields.find(f => f.name === "⏰ Wieder da")?.value;
            if (alt === neu) return true;

            const embed = EmbedBuilder.from(e.embed).setFields([{ name: "⏰ Wieder da", value: neu }]);
            await m.edit({ embeds: [embed] });
            return true;
        }
        return false;
    });
}


async function schliesse(guild, uid, grund) {

    return sicher(guild, "Schließen", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        await post(kanal, "kue", Date.now(), [], `Gekündigt/entlassen.\n**Grund:** ${grund || "–"}`);

        if (kanal.parentId !== A.geschlossen) {
            await kanal.setParent(A.geschlossen, { lockPermissions: false });
        }

        return kanal;
    });
}


// ---------- Einträge ----------

async function manuellerEintrag(guild, member, text, vonId) {

    let kanal = findeAkte(guild, member.id);

    if (!kanal) {
        kanal = (await sichereAkte(guild, member, null, member.joinedTimestamp || Date.now())).kanal;
    }

    await post(kanal, "eintrag", Date.now(), [vonId, ""], text, [{ name: "Von", value: `<@${vonId}>`, inline: true }]);
    return kanal;
}

async function sanktion(guild, uid, d) {

    return sicher(guild, "Sanktion", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        const status = d.offen ? "o" : (d.bezahlt ? "b" : "n");

        const felder = [
            { name: "Betrag", value: d.betrag > 0 ? formatBetrag(d.betrag) : "keine Geldstrafe", inline: true },
            { name: "Strikes", value: d.strikes > 0 ? `+${d.strikes}` + (d.stand ? ` (Stand ${d.stand})` : "") : "keine", inline: true },
            { name: "Status", value: status === "o" ? "🟡 Offen" : status === "b" ? "🟢 Bezahlt" : "ℹ️ Keine Zahlung", inline: true }
        ];

        if (d.von) felder.push({ name: "Ausgestellt von", value: `<@${d.von}>`, inline: true });
        if (d.frist) felder.push({ name: "Frist", value: `<t:${d.frist}:F>`, inline: true });
        if (d.kuendigung) felder.push({ name: "Folge", value: "❌ Kündigung", inline: false });

        return post(kanal, "sank", d.ts || Date.now(), [d.betrag || 0, d.strikes || 0, status],
            d.verstoesse, felder);
    });
}

async function sanktionBezahlt(guild, uid) {

    return sicher(guild, "Sanktion bezahlt", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        const eintraege = await holeEintraege(kanal);
        let anzahl = 0;

        for (const e of eintraege) {

            if (e.typ !== "sank" || e.p[2] !== "o") continue;

            const felder = e.embed.fields.map(f =>
                f.name === "Status" ? { name: "Status", value: "🟢 Bezahlt", inline: true } : { name: f.name, value: f.value, inline: f.inline }
            ).filter(f => f.name !== "Frist");

            const embed = EmbedBuilder.from(e.embed)
                .setFields(felder)
                .setFooter({ text: [PREFIX, "sank", e.ts, e.p[0], e.p[1], "b"].join("|") });

            await e.msg.edit({ embeds: [embed] });
            anzahl++;
        }

        if (anzahl > 0) {
            await post(kanal, "zahlung", Date.now(), [0, "sanktion"], `${anzahl} Sanktion(en) wurden als bezahlt markiert.`);
        }

        return anzahl;
    });
}

// Wochen-Auszahlung (Sonntag 15 Uhr) pro Person festhalten
async function woche(guild, uid, d) {

    return sicher(guild, "Wochen-Auszahlung", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        const letzte = await kanal.messages.fetch({ limit: 30 });
        const schon = [...letzte.values()].map(parse).filter(Boolean)
            .some(e => e.typ === "woche" && e.ts === d.ende);
        if (schon) return null;

        const text =
            `⏱️ Arbeitszeit: **${zeit(d.minuten)}**` + (d.platz ? ` (Platz ${d.platz})` : "") + `\n` +
            `🏆 Stunden-Sonderzahlung: **${formatBetrag(d.stunden)}**\n` +
            `🌙 Nachtschicht: **${formatBetrag(d.nacht)}**\n` +
            `🚖 Fahrten-Bonus (offen): **${formatBetrag(d.fahrtenBonus)}** (${d.fahrten} Fahrten)` +
            ((d.casino || 0) > 0 ? `\n💎 Diamond Casino: **${formatBetrag(d.casino)}**` : "");

        return post(kanal, "woche", d.ende, [d.minuten, d.stunden, d.nacht, d.fahrtenBonus, d.fahrten, "", d.casino || 0], text);
    });
}

async function zahlung(guild, uid, betrag, text, was) {

    return sicher(guild, "Zahlung", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        return post(kanal, "zahlung", Date.now(), [betrag, was], text);
    });
}

// Prüft, ob in der letzten Woche alles bezahlt ist, und schreibt dann die Notiz
async function pruefeAllesBezahlt(guild, uid) {

    return sicher(guild, "Alles-bezahlt-Prüfung", async () => {

        const kanal = findeAkte(guild, uid);
        if (!kanal) return null;

        const eintraege = await holeEintraege(kanal);
        const wochen = eintraege.filter(e => e.typ === "woche");
        const w = wochen[wochen.length - 1];
        if (!w) return null;

        const [, stunden, nacht, fahrtenBonus, , flags, casino] = w.p;
        const f = flags || "";

        if (f.includes("A")) return null;
        if (Number(stunden) + Number(nacht) + Number(fahrtenBonus) + Number(casino || 0) <= 0) return null;
        if (Number(casino || 0) > 0 && !f.includes("D")) return null;
        if (Number(stunden) > 0 && !f.includes("S")) return null;
        if (Number(nacht) > 0 && !f.includes("N")) return null;

        const fahrtenbuch = require("./fahrtenbuch.js");
        if (fahrtenbuch.alleFahrten().some(t => t.uid === uid && t.status === "O")) return null;

        const neu = w.p.slice();
        neu[5] = f + "A";
        await w.msg.edit({ embeds: [EmbedBuilder.from(w.embed).setFooter({ text: [PREFIX, "woche", w.ts, ...neu].join("|") })] });

        return post(kanal, "zahlung", Date.now(), [0, "alles"], "✅ **Person hat alle Bezahlungen erhalten.**");
    });
}

// Offene Wochen-Beträge (Stunden/Nacht/Casino) einer Person bis cutoff (ms). anwenden=true markiert sie als bezahlt.
async function wochenOffen(guild, uid, cutoff, anwenden, wer) {

    const kanal = findeAkte(guild, uid);
    if (!kanal) return { summe: 0, teile: [] };

    const eintraege = await holeEintraege(kanal);
    let summe = 0;
    const alle = [];

    for (const w of eintraege.filter(e => e.typ === "woche" && e.ts < cutoff)) {

        const p = w.p.slice();
        let flags = p[5] || "";
        const teile = [];

        if (!flags.includes("S") && Number(p[1]) > 0) { teile.push(["Stunden-Sonderzahlung", Number(p[1]), "stunden"]); }
        if (!flags.includes("N") && Number(p[2]) > 0) { teile.push(["Nachtschicht-Zuschlag", Number(p[2]), "nacht"]); }
        if (!flags.includes("D") && Number(p[6] || 0) > 0) { teile.push(["Diamond Casino", Number(p[6]), "casino"]); }

        if (!teile.length) continue;

        summe += teile.reduce((x, t) => x + t[1], 0);
        alle.push(...teile);

        if (anwenden) {
            for (const f of ["S", "N", "D"]) if (!flags.includes(f)) flags += f;
            p[5] = flags;
            await w.msg.edit({ embeds: [EmbedBuilder.from(w.embed).setFooter({ text: [PREFIX, "woche", w.ts, ...p].join("|") })] });
            for (const [name, betrag, was] of teile) {
                await post(kanal, "zahlung", Date.now(), [betrag, was], `${name} über **${formatBetrag(betrag)}** wurde bezahlt.\n${wer}`);
            }
        }
    }

    if (anwenden && alle.length) await pruefeAllesBezahlt(guild, uid);

    return { summe, teile: alle };
}

// /auszahlung bezahlt (alles in einem Befehl: Fahrten, Stunden, Nachtschicht, Casino)
async function auszahlungBezahlt(interaction) {

    if (!istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    const ziel = interaction.options.getUser("mitarbeiter");
    const art = interaction.options.getString("art") === "beides" ? "alles" : interaction.options.getString("art");
    const modus = interaction.options.getString("modus") || "alles";

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const fahrtenbuch = require("./fahrtenbuch.js");
    const zeilen = [];

    // ----- Fahrten -----
    if (art === "alles" || art === "fahrten") {

        const r = await fahrtenbuch.bezahltFahrten(interaction, ziel, art === "fahrten" ? modus : "alles");

        if (r.auswahlGezeigt) return;   // manuelle Auswahl läuft über das Menü

        zeilen.push(r.anzahl > 0
            ? `🚖 ${r.anzahl} Fahrt(en) bezahlt (Bonus ${formatBetrag(r.bonus)}, Abgabe ${formatBetrag(r.abgabe)})`
            : "🚖 Keine offenen Fahrten.");
    }

    // ----- Wochen-Beträge -----
    if (art !== "fahrten") {

        const kanal = findeAkte(guild, ziel.id);

        if (!kanal) {
            zeilen.push("❌ Keine Personalakte vorhanden (Stunden/Nacht/Casino nicht markiert).");
        } else {

            const eintraege = await holeEintraege(kanal);
            const wochen = eintraege.filter(e => e.typ === "woche");
            const w = wochen[wochen.length - 1];

            if (!w) {
                zeilen.push("ℹ️ Es gibt noch keine Wochen-Auszahlung für diese Person.");
            } else {

                const p = w.p.slice();
                let flags = p[5] || "";
                const setze = [];

                if ((art === "stunden" || art === "alles") && !flags.includes("S")) { flags += "S"; if (Number(p[1]) > 0) setze.push(["Stunden-Sonderzahlung", Number(p[1]), "stunden"]); }
                if ((art === "nacht" || art === "alles") && !flags.includes("N")) { flags += "N"; if (Number(p[2]) > 0) setze.push(["Nachtschicht-Zuschlag", Number(p[2]), "nacht"]); }
                if ((art === "casino" || art === "alles") && !flags.includes("D")) { flags += "D"; if (Number(p[6] || 0) > 0) setze.push(["Diamond Casino", Number(p[6]), "casino"]); }

                p[5] = flags;
                await w.msg.edit({ embeds: [EmbedBuilder.from(w.embed).setFooter({ text: [PREFIX, "woche", w.ts, ...p].join("|") })] });

                for (const [name, betrag, was] of setze) {
                    await post(kanal, "zahlung", Date.now(), [betrag, was],
                        `${name} über **${formatBetrag(betrag)}** wurde bezahlt.\nBestätigt von <@${interaction.user.id}>.`);
                }

                if (setze.length > 0) {
                    try {
                        await ziel.send(`✅ **Auszahlung bestätigt**\n${setze.map(s => `${s[0]}: **${formatBetrag(s[1])}**`).join("\n")}`);
                    } catch (error) { /* DMs aus */ }
                }

                zeilen.push(setze.length > 0
                    ? `💰 ${setze.map(s => `${s[0]} (${formatBetrag(s[1])})`).join(", ")} bezahlt`
                    : "💰 Stunden/Nacht/Casino: nichts Neues zu markieren.");
            }

            await pruefeAllesBezahlt(guild, ziel.id);
        }
    }

    return interaction.editReply({ content: `✅ Für <@${ziel.id}>:\n${zeilen.join("\n")}` });
}


// ---------- /personalakte start ----------

async function istGestartet(guild) {

    try {
        const kanal = await guild.channels.fetch(config.systemLogKanal);
        const pins = await kanal.messages.fetchPinned();
        const liste = pins.messages ? [...pins.messages.values()] : [...pins.values()];
        return liste.some(m => (m.embeds[0]?.footer?.text || "") === MARKER_START);
    } catch (error) {
        return false;
    }
}

async function starten(interaction, d) {

    if (!istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    const guild = interaction.guild;

    if (await istGestartet(guild)) {
        return interaction.reply({ content: "ℹ️ Der Akten-Start wurde schon einmal durchgeführt.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    await interaction.editReply({ content: "⏳ Akten-Start läuft … ich lese Team-Updates, Sanktionen und die ganze Stempeluhr. Das kann einige Minuten dauern, bitte warten." });

    await guild.members.fetch();

    const mitglieder = [...guild.roles.cache.get(config.mitarbeiterRolle)?.members.values() || []].filter(m => !m.user.bot);

    const ids = new Set(mitglieder.map(m => m.id));

    // --- Team-Updates: Einstellung / Beförderung / Degradierung ---
    const events = {};

    try {
        const kanal = await guild.channels.fetch(config.teamUpdateKanal);
        const msgs = await holeAlle(kanal);

        for (const m of msgs) {

            const e = m.embeds[0];
            if (!e || !e.title || m.author.id !== guild.client.user.id) continue;

            const uid = /<@!?(\d+)>/.exec(e.description || "")?.[1];
            if (!uid || !ids.has(uid)) continue;

            let typ = null, text = null;
            const desc = e.description || "";

            if (e.title.includes("Einstellung")) {
                typ = "ein";
                const r = /als \*\*(.+?)\*\* eingestellt/.exec(desc)?.[1];
                text = `Eingestellt als **${r || "?"}**.` + (/\*\*Grund:\*\* (.+)/s.exec(desc) ? `\n**Grund:** ${/\*\*Grund:\*\* (.+?)(?:\n\n|$)/s.exec(desc)[1]}` : "");
            } else if (e.title.includes("Beförderung")) {
                typ = "bef";
                text = `Befördert zum **${/zum \*\*(.+?)\*\* befördert/.exec(desc)?.[1] || "?"}**.`;
            } else if (e.title.includes("Degradierung")) {
                typ = "deg";
                text = `Gesetzt auf **${/auf \*\*(.+?)\*\* gesetzt/.exec(desc)?.[1] || "?"}**.`;
            }

            if (!typ) continue;

            (events[uid] = events[uid] || []).push({ typ, text, ts: m.createdTimestamp });
        }
    } catch (error) {
        console.error("Akten-Start: Team-Updates:", error.message);
        syslog.log(guild, "Akten-Start: Team-Updates nicht lesbar", error.message);
    }

    // --- Sanktionen ---
    const sanktionen = {};

    try {
        const kanal = await guild.channels.fetch(config.sanktionsKanal);
        const msgs = await holeAlle(kanal);

        for (const m of msgs) {

            if (m.author.id !== guild.client.user.id) continue;

            const e = m.embeds[0];
            const f = /^diamond-taxi-sanktion-(offen|bezahlt|ohne)-(\d+)-\d+(?:\|([^|]*)\|(\d+)(\|K)?)?$/.exec(e?.footer?.text || "");
            if (!f || !ids.has(f[2])) continue;

            const feld = n => e.fields.find(x => x.name === n)?.value || "";
            const betrag = parseInt(feld("Gesamtbetrag").replace(/[^0-9]/g, ""), 10) || 0;
            const frist = /<t:(\d+):F>/.exec(feld("Frist"))?.[1];

            (sanktionen[f[2]] = sanktionen[f[2]] || []).push({
                ts: m.createdTimestamp,
                verstoesse: feld("Verstöße"),
                betrag,
                strikes: parseInt(f[4] || "0", 10),
                offen: f[1] === "offen",
                bezahlt: f[1] === "bezahlt",
                von: /<@!?(\d+)>/.exec(feld("Ausgestellt von"))?.[1],
                frist: f[1] === "offen" ? frist : null,
                kuendigung: !!f[5]
            });
        }
    } catch (error) {
        console.error("Akten-Start: Sanktionen:", error.message);
        syslog.log(guild, "Akten-Start: Sanktionen nicht lesbar", error.message);
    }

    // --- Stempeluhr: gesamte Arbeitszeit bis zum letzten Auszahlungs-Stichtag ---
    const minuten = {};
    const auszahlung = require("./auszahlung.js");
    const stichtag = auszahlung.fenster().start.getTime();

    try {
        const kanal = await guild.channels.fetch(config.stempeluhrKanal);
        const msgs = await holeAlle(kanal, 200000);

        for (const m of msgs) {

            if (m.createdTimestamp >= stichtag) continue;

            const info = d.parseStempelNachricht(m.embeds[0]);
            if (!info || info.typ !== "aus" || info.arbeitszeitMinuten === null) continue;

            const mitglied = d.findeMitgliedNachName(guild, info.name);
            if (!mitglied || !ids.has(mitglied.id)) continue;

            minuten[mitglied.id] = (minuten[mitglied.id] || 0) + info.arbeitszeitMinuten;
        }
    } catch (error) {
        console.error("Akten-Start: Stempeluhr:", error.message);
        syslog.log(guild, "Akten-Start: Stempeluhr nicht lesbar", error.message);
    }

    // --- Akten anlegen ---
    let neu = 0, uebersprungen = 0;
    const fehler = [];

    for (const m of mitglieder) {

        try {

            const ev = (events[m.id] || []).sort((a, b) => a.ts - b.ts);
            const ersterTs = ev.length ? ev[0].ts : (m.joinedTimestamp || Date.now());

            const r = await sichereAkte(guild, m, null, ersterTs);

            if (!r.neu) { uebersprungen++; continue; }

            if (ev.length === 0 || ev[0].typ !== "ein") {
                await post(r.kanal, "hinweis", ersterTs, [],
                    `Einstellungsdatum nicht gefunden – als Datum wurde der Serverbeitritt (${datum(ersterTs)}) verwendet.`);
            }

            for (const e of ev) await post(r.kanal, e.typ, e.ts, [], e.text);

            for (const s of (sanktionen[m.id] || []).sort((a, b) => a.ts - b.ts)) {
                await sanktion(guild, m.id, s);
            }

            await post(r.kanal, "stat", Date.now(), [minuten[m.id] || 0, stichtag],
                `Gesamte Arbeitszeit bis zum Akten-Start: **${zeit(minuten[m.id] || 0)}**`);

            neu++;
            await wait(1200);

        } catch (error) {
            fehler.push(`${m.displayName}: ${error.message}`);
        }
    }

    if (fehler.length > 0) {

        syslog.log(guild, "Akten-Start: Fehler bei einigen Personen", fehler.join("\n").slice(0, 3500));

        return interaction.editReply({
            content:
                `⚠️ ${neu} Akten angelegt, ${fehler.length} Fehler (siehe System-Log, z. B. fehlende Rechte "Kanäle verwalten").\n` +
                `Der Start ist **noch nicht abgeschlossen** – du kannst \`/personalakte start\` nach der Fehlerbehebung erneut ausführen ` +
                `(vorhandene Akten werden übersprungen).`
        });
    }

    // Abschluss: Marker setzen + Befehl entfernen
    try {
        const sl = await guild.channels.fetch(config.systemLogKanal);
        const mk = await sl.send({
            embeds: [new EmbedBuilder().setTitle("📁 Personalakten gestartet").setColor(0x1abc9c)
                .setDescription(`${neu} Akten angelegt. Der Befehl \`/personalakte\` wird entfernt.`)
                .setFooter({ text: MARKER_START }).setTimestamp()]
        });
        await mk.pin().catch(() => {});
    } catch (error) {
        console.error("Akten-Start: Marker:", error.message);
    }

    try {
        const cmds = await guild.commands.fetch();
        const c = cmds.find(x => x.name === "personalakte");
        if (c) await c.delete();
    } catch (error) {
        console.error("Akten-Start: Befehl entfernen:", error.message);
    }

    return interaction.editReply({
        content: `✅ Akten-Start fertig: **${neu}** Akten angelegt, ${uebersprungen} schon vorhanden. Der Befehl \`/personalakte\` ist jetzt entfernt.`
    });
}


// ---------- /freigeben (Akte per DM an den Mitarbeiter) ----------

async function freigeben(interaction) {

    if (!istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    const ziel = interaction.options.getUser("mitarbeiter");

    await interaction.deferReply({ ephemeral: true });

    const kanal = findeAkte(interaction.guild, ziel.id);
    if (!kanal) return interaction.editReply({ content: "❌ Für diese Person gibt es keine Personalakte." });

    const eintraege = (await holeEintraege(kanal)).filter(e => e.typ !== "stat");

    const bloecke = eintraege.map(e => {
        const titel = e.embed.title || "";
        const felder = e.embed.fields.map(f => `${f.name}: ${f.value}`).join(" · ");
        return `**${titel}** – ${datum(e.ts)}\n${e.embed.description && e.embed.description !== "​" ? e.embed.description + "\n" : ""}${felder}`;
    });

    const teile = [];
    let aktuell = `📁 **Deine Personalakte** (freigegeben von ${interaction.user.username})\n\n`;

    for (const b of bloecke) {
        if (aktuell.length + b.length + 2 > 1900) { teile.push(aktuell); aktuell = ""; }
        aktuell += b.slice(0, 1800) + "\n\n";
    }

    if (aktuell.trim()) teile.push(aktuell);

    try {
        for (const t of teile) await ziel.send(t);
    } catch (error) {
        return interaction.editReply({ content: "❌ DM konnte nicht zugestellt werden (DMs deaktiviert?)." });
    }

    await post(kanal, "hinweis", Date.now(), [], `Akte wurde von <@${interaction.user.id}> an den Mitarbeiter freigegeben.`);

    return interaction.editReply({ content: `✅ Die Akte wurde <@${ziel.id}> per DM geschickt (${eintraege.length} Einträge).` });
}


// ---------- /self-info ----------

async function sammle(guild, uid) {

    const kanal = findeAkte(guild, uid);
    const eintraege = kanal ? await holeEintraege(kanal) : [];

    const fahrtenbuch = require("./fahrtenbuch.js");
    const sanktionenModul = require("./sanktionen.js");

    await fahrtenbuch.lade(guild).catch(() => {});

    const trips = fahrtenbuch.alleFahrten().filter(t => t.uid === uid && t.status !== "D");

    const stat = eintraege.filter(e => e.typ === "stat").pop();
    const wochen = eintraege.filter(e => e.typ === "woche");

    let minuten = stat ? Number(stat.p[0]) : 0;
    const cutoff = stat ? Number(stat.p[1]) : 0;

    let stundenBonus = 0, nachtBonus = 0, casinoBonus = 0;

    for (const w of wochen) {
        if (w.ts <= cutoff) continue;
        minuten += Number(w.p[0]);
        stundenBonus += Number(w.p[1]);
        nachtBonus += Number(w.p[2]);
        casinoBonus += Number(w.p[6] || 0);
    }

    const f = { taxi: 0, tour: 0, limousine: 0, bus: 0 };
    let fahrtenBonus = 0, fahrtenBonusOffen = 0, limoBehalten = 0;

    for (const t of trips) {
        f[t.art]++;
        fahrtenBonus += t.bonus;
        if (t.status === "O") fahrtenBonusOffen += t.bonus;
        if (t.art === "limousine") limoBehalten += Math.max(0, t.preis - t.abgabe);
    }

    const sank = eintraege.filter(e => e.typ === "sank");
    const sankSumme = sank.reduce((a, e) => a + Number(e.p[0]), 0);
    const sankOffen = sank.filter(e => e.p[2] === "o").reduce((a, e) => a + Number(e.p[0]), 0);

    let strikes = 0;
    try {
        strikes = (await sanktionenModul.holeHistorie(guild, uid)).aktiveStrikes;
    } catch (error) { /* egal */ }

    return {
        eintraege, minuten, stundenBonus, nachtBonus, casinoBonus, f, trips, fahrtenBonus, fahrtenBonusOffen, limoBehalten,
        sank, sankSumme, sankOffen, strikes,
        einnahmen: stundenBonus + nachtBonus + casinoBonus + fahrtenBonus + limoBehalten
    };
}

function baueSelfInfo(guild, name, s) {

    const max = config.maxStrikes;

    const embed = new EmbedBuilder()
        .setTitle(`📋 Deine Übersicht – ${name}`)
        .setColor(0x1abc9c)
        .addFields(
            { name: "⏱️ Arbeitszeit gesamt", value: zeit(s.minuten), inline: true },
            { name: "🚖 Fahrten gesamt", value: `${s.trips.length}\n🚕 ${s.f.taxi} · 🗺️ ${s.f.tour} · 🎩 ${s.f.limousine} · 🚌 ${s.f.bus}`, inline: true },
            { name: "💰 Einnahmen gesamt", value: formatBetrag(s.einnahmen), inline: true },
            {
                name: "Aufschlüsselung",
                value:
                    `🏆 Stunden-Sonderzahlungen: ${formatBetrag(s.stundenBonus)}\n` +
                    `🌙 Nachtschicht: ${formatBetrag(s.nachtBonus)}\n` +
                    `💎 Diamond Casino: ${formatBetrag(s.casinoBonus)}\n` +
                    `🚖 Fahrten-Bonus: ${formatBetrag(s.fahrtenBonus)} (davon noch offen: ${formatBetrag(s.fahrtenBonusOffen)})\n` +
                    `🎩 Limousine (dein Anteil): ${formatBetrag(s.limoBehalten)}`
            },
            { name: "⚠️ Aktive Strikes", value: `**${Math.min(s.strikes, max)}/${max}**`, inline: true },
            { name: "⚖️ Sanktionen", value: `${s.sank.length} insgesamt`, inline: true },
            {
                name: "Sanktions-Beträge",
                value: `Gesamt: ${formatBetrag(s.sankSumme)}\nBezahlt: ${formatBetrag(s.sankSumme - s.sankOffen)}\nOffen: ${formatBetrag(s.sankOffen)}`,
                inline: true
            }
        )
        .setFooter({ text: "Nur für dich sichtbar" });

    return embed;
}

function volleSeiten(s) {

    const zeilen = [];

    for (const e of s.eintraege) {

        if (e.typ === "sank") {
            const status = e.p[2] === "o" ? "🟡 offen" : e.p[2] === "b" ? "🟢 bezahlt" : "ℹ️ keine Zahlung";
            const verstoesse = (e.embed.description || "").replace(/\n/g, " ").slice(0, 300);
            zeilen.push({ ts: e.ts, text: `⚖️ ${datum(e.ts)} · **${formatBetrag(e.p[0])}** · ${e.p[1] > 0 ? `+${e.p[1]} Strike(s)` : "kein Strike"} · ${status}\n${verstoesse}` });
        } else if (e.typ === "woche") {
            zeilen.push({ ts: e.ts, text: `📅 ${datum(e.ts)} · Woche: ${zeit(Number(e.p[0]))} · Stunden-Bonus ${formatBetrag(e.p[1])} · Nachtschicht ${formatBetrag(e.p[2])}${Number(e.p[6] || 0) > 0 ? ` · Casino ${formatBetrag(e.p[6])}` : ""}` });
        } else if (e.typ === "zahlung") {
            if (e.p[1] === "alles") continue;
            const art = { stunden: "Stunden-Sonderzahlung", nacht: "Nachtschicht", casino: "Diamond Casino", fahrten: "Fahrtenbuch", sanktion: "Sanktion(en)" }[e.p[1]] || "Zahlung";
            zeilen.push({ ts: e.ts, text: `💸 ${datum(e.ts)} · ${art}${Number(e.p[0]) > 0 ? `: **${formatBetrag(e.p[0])}**` : ""} bezahlt` });
        }
    }

    zeilen.sort((a, b) => a.ts - b.ts);

    const seiten = [];
    let aktuell = "";

    for (const z of zeilen) {
        if (aktuell.length + z.text.length + 2 > 3800) { seiten.push(aktuell); aktuell = ""; }
        aktuell += z.text + "\n\n";
    }

    if (aktuell) seiten.push(aktuell);

    return seiten.length ? seiten : ["Noch keine Sanktionen oder Auszahlungen vorhanden."];
}

async function selfInfo(interaction) {

    const member = interaction.member;

    if (!member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das ist nur für Mitarbeiter.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const s = await sammle(interaction.guild, interaction.user.id);

    return interaction.editReply({
        embeds: [baueSelfInfo(interaction.guild, member.displayName, s)],
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`ak_voll|${interaction.user.id}|0`).setLabel("Weiter – volle Information").setStyle(ButtonStyle.Primary)
        )]
    });
}

async function handleKomponente(interaction) {

    const [, uid, seiteText] = interaction.customId.split("|");

    if (interaction.user.id !== uid) {
        return interaction.reply({ content: "❌ Das ist nicht deine Übersicht.", ephemeral: true });
    }

    await interaction.deferUpdate();

    const s = await sammle(interaction.guild, uid);

    const seiten = volleSeiten(s);
    const seite = Math.max(0, Math.min(parseInt(seiteText, 10) || 0, seiten.length - 1));

    const reihe = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ak_voll|${uid}|${seite - 1}`).setLabel("◀").setStyle(ButtonStyle.Secondary).setDisabled(seite === 0),
        new ButtonBuilder().setCustomId(`ak_voll|${uid}|${seite + 1}`).setLabel("▶").setStyle(ButtonStyle.Secondary).setDisabled(seite >= seiten.length - 1),
        new ButtonBuilder().setCustomId(`ak_zurueck|${uid}|0`).setLabel("Zurück zur Übersicht").setStyle(ButtonStyle.Primary)
    );

    return interaction.editReply({
        embeds: [new EmbedBuilder()
            .setTitle("📜 Alle Sanktionen & Auszahlungen")
            .setColor(0x1abc9c)
            .setDescription(seiten[seite])
            .setFooter({ text: `Seite ${seite + 1}/${seiten.length}` })],
        components: [reihe]
    });
}

async function handleZurueck(interaction) {

    const uid = interaction.customId.split("|")[1];

    if (interaction.user.id !== uid) {
        return interaction.reply({ content: "❌ Das ist nicht deine Übersicht.", ephemeral: true });
    }

    await interaction.deferUpdate();

    const s = await sammle(interaction.guild, uid);

    return interaction.editReply({
        embeds: [baueSelfInfo(interaction.guild, interaction.member.displayName, s)],
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`ak_voll|${uid}|0`).setLabel("Weiter – volle Information").setStyle(ButtonStyle.Primary)
        )]
    });
}


// ---------- /eintrag ----------

function hoheRolle(member) {
    return [config.rollen["CEO"], config.rollen["Geschäftsleitung"]].some(id => member.roles.cache.has(id));
}

function eintragVon(e) {
    return e.p[0] || /<@!?(\d+)>/.exec(e.embed.fields.find(f => f.name === "Von")?.value || "")?.[1] || null;
}

function darfAendern(member, e) {
    return hoheRolle(member) || eintragVon(e) === member.id;
}

async function eintragBefehl(interaction) {

    if (!istLeitung(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    const sub = interaction.options.getSubcommand();
    const ziel = interaction.options.getMember("mitarbeiter");

    if (!ziel) return interaction.reply({ content: "❌ Person nicht auf dem Server gefunden.", ephemeral: true });

    await interaction.deferReply({ ephemeral: true });

    if (sub === "hinzufuegen") {

        const text = interaction.options.getString("text");
        const kanal = await manuellerEintrag(interaction.guild, ziel, text, interaction.user.id);

        return interaction.editReply({ content: `✅ Eintrag in die Akte von <@${ziel.id}> geschrieben (<#${kanal.id}>).` });
    }

    const kanal = findeAkte(interaction.guild, ziel.id);
    if (!kanal) return interaction.editReply({ content: "❌ Für diese Person gibt es keine Personalakte." });

    const liste = (await holeEintraege(kanal))
        .filter(e => e.typ === "eintrag" && e.p[1] !== "d" && darfAendern(interaction.member, e))
        .slice(-25).reverse();

    if (liste.length === 0) {
        return interaction.editReply({ content: "ℹ️ Keine Einträge, die du ändern darfst." });
    }

    return interaction.editReply({
        content: sub === "bearbeiten" ? "✏️ Welchen Eintrag möchtest du **bearbeiten**?" : "🗑️ Welchen Eintrag möchtest du **löschen**?",
        components: [new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId(`ak_es|${sub}|${ziel.id}`)
                .setPlaceholder("Eintrag wählen")
                .addOptions(liste.map(e => ({
                    label: `${new Date(e.ts).toLocaleDateString("de-DE")} – ${(e.embed.description || "").replace(/\s+/g, " ").slice(0, 70)}`.slice(0, 100),
                    value: e.msg.id
                })))
        )]
    });
}

async function holeEintragFuerAenderung(interaction, uid, msgId) {

    const kanal = findeAkte(interaction.guild, uid);
    if (!kanal) return null;

    const msg = await kanal.messages.fetch(msgId).catch(() => null);
    const e = msg ? parse(msg) : null;

    if (!e || e.typ !== "eintrag" || e.p[1] === "d" || !darfAendern(interaction.member, e)) return null;

    return e;
}

async function handleEintragAuswahl(interaction) {

    const [, sub, uid] = interaction.customId.split("|");
    const msgId = interaction.values[0];

    const e = await holeEintragFuerAenderung(interaction, uid, msgId);

    if (!e) return interaction.update({ content: "❌ Eintrag nicht gefunden oder du darfst ihn nicht ändern.", components: [] });

    if (sub === "bearbeiten") {

        return interaction.showModal(
            new ModalBuilder()
                .setCustomId(`ak_em|${uid}|${msgId}`)
                .setTitle("Eintrag bearbeiten")
                .addComponents(new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId("text").setLabel("Text").setStyle(TextInputStyle.Paragraph)
                        .setMaxLength(3500).setRequired(true).setValue((e.embed.description || "").slice(0, 3500))
                ))
        );
    }

    // Löschen: Text bleibt stehen, Vermerk kommt dazu
    const felder = e.embed.fields.map(f => ({ name: f.name, value: f.value, inline: f.inline }));
    felder.push({ name: "🗑️ Gelöscht", value: `gelöscht von <@${interaction.user.id}> (<t:${Math.floor(Date.now() / 1000)}:f>)` });

    const embed = EmbedBuilder.from(e.embed)
        .setTitle("📝 Eintrag (gelöscht)")
        .setColor(0x95a5a6)
        .setFields(felder)
        .setFooter({ text: [PREFIX, "eintrag", e.ts, eintragVon(e) || "", "d"].join("|") });

    await e.msg.edit({ embeds: [embed] });

    return interaction.update({ content: "✅ Eintrag als **gelöscht** markiert (bleibt als Vermerk sichtbar).", components: [] });
}

async function handleEintragModal(interaction) {

    const [, uid, msgId] = interaction.customId.split("|");

    const e = await holeEintragFuerAenderung(interaction, uid, msgId);

    if (!e) return interaction.reply({ content: "❌ Eintrag nicht gefunden oder du darfst ihn nicht ändern.", ephemeral: true });

    const felder = e.embed.fields.filter(f => f.name !== "✏️ Bearbeitet").map(f => ({ name: f.name, value: f.value, inline: f.inline }));
    felder.push({ name: "✏️ Bearbeitet", value: `bearbeitet von <@${interaction.user.id}> (<t:${Math.floor(Date.now() / 1000)}:f>)` });

    const embed = EmbedBuilder.from(e.embed)
        .setDescription(interaction.fields.getTextInputValue("text"))
        .setFields(felder)
        .setFooter({ text: [PREFIX, "eintrag", e.ts, eintragVon(e) || "", ""].join("|") });

    await e.msg.edit({ embeds: [embed] });

    return interaction.reply({ content: "✅ Eintrag wurde bearbeitet.", ephemeral: true });
}


module.exports = {
    legeAn, statusEintrag, abmeldeEintrag, setzeAbmeldeTimer, schliesse, sanktion, sanktionBezahlt, woche, zahlung, pruefeAllesBezahlt,
    auszahlungBezahlt, wochenOffen, starten, istGestartet, freigeben, selfInfo, eintragBefehl,
    handleKomponente, handleZurueck, findeAkte, handleEintragAuswahl, handleEintragModal,
    _test: { parse, sammle, volleSeiten }
};
