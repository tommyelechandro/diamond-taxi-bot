const { EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require("discord.js");
const config = require("./config.js");

// ======================================================
// EVENTS / LOSVERKAUF (z. B. Autoverlosung)
//  /event öffnen | zu | verlängern   (Leitungsebene + Eventmanagement)
//  /lose                              (Mitarbeiter) -> Ausweisbild optional, Formular mit Name, Telefon, Anzahl, Betrag
//  /eventtest                         (einmaliger Testlauf: nur der Aussteller bekommt DMs, kein Ping; danach verschwindet der Befehl)
// Speicher: Event-Nachricht im Event-Kanal, Footer:
//   diamond-taxi-event|id|o/z|endeMs|test(0/1)|losPreis|prov|p3|p10|p20|pUeber
// Verkäufe: je ein Embed im Event-Kanal, Footer:
//   diamond-taxi-los|eventId|uid|von|bis|anzahl|betrag|behalten
// Test-Marker: diamond-taxi-event-testdone
// ======================================================

const E = config.events;
const EV = "diamond-taxi-event";
const LOS = "diamond-taxi-los";
const TESTDONE = "diamond-taxi-event-testdone";

const geld = n => Number(n).toLocaleString("de-DE") + " $";
const wait = ms => new Promise(r => setTimeout(r, ms));
const sperren = new Map();      // eventId -> Promise (Losnummern nacheinander vergeben)
const ausweise = new Map();     // Schlüssel -> { url, name, ts }
let offenCache = null;          // { id, msgId, ende, test }
let cacheZeit = 0;

function istBerechtigt(member) {
    return [config.leitungRolle, ...config.leitungsebene, config.zusatzRollen["Eventmanagement"]]
        .some(id => id && member.roles.cache.has(id));
}

async function kanalHolen(guild) {
    return guild.channels.fetch(E.kanal);
}

function parseDatum(text) {
    const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2})[:.](\d{2}))?\s*$/.exec(text || "");
    if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59, 0, 0);
    return isNaN(d.getTime()) ? null : d;
}

function parseEvent(msg) {
    const f = msg.embeds[0]?.footer?.text || "";
    const p = f.split("|");
    if (p[0] !== EV) return null;
    return {
        msg, id: p[1], status: p[2], ende: Number(p[3]), test: p[4] === "1",
        losPreis: Number(p[5]), prov: Number(p[6]),
        pakete: { 3: Number(p[7]) || 0, 10: Number(p[8]) || 0, 20: Number(p[9]) || 0, ueber: Number(p[10]) || 0 },
        beschreibung: (msg.embeds[0].description || "").replace(/\u200b/g, ""),
        name: msg.embeds[0].title.replace(/^🎟️ (TEST: )?/, "")
    };
}

async function alleEvents(guild) {
    const kanal = await kanalHolen(guild);
    const msgs = await kanal.messages.fetch({ limit: 100 });
    return [...msgs.values()].filter(m => m.author.id === guild.client.user.id).map(parseEvent).filter(Boolean);
}

async function offenesEvent(guild, frisch = false) {
    if (!frisch && offenCache !== undefined && Date.now() - cacheZeit < 5 * 60 * 1000) {
        return offenCache ? (await alleEvents(guild)).find(e => e.id === offenCache.id && e.status === "o") || null : null;
    }
    const e = (await alleEvents(guild)).find(x => x.status === "o") || null;
    offenCache = e ? { id: e.id, ende: e.ende, test: e.test } : null;
    cacheZeit = Date.now();
    return e;
}

async function verkaeufe(guild, eventId) {
    const kanal = await kanalHolen(guild);
    const liste = [];
    let before;
    for (let i = 0; i < 10; i++) {
        const batch = await kanal.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
        if (!batch.size) break;
        for (const m of batch.values()) {
            const p = (m.embeds[0]?.footer?.text || "").split("|");
            if (m.author.id === guild.client.user.id && p[0] === LOS && p[1] === eventId) {
                liste.push({ uid: p[2], von: +p[3], bis: +p[4], anzahl: +p[5], betrag: +p[6], behalten: +p[7] });
            }
        }
        before = batch.last().id;
    }
    return liste.sort((a, b) => a.von - b.von);
}

async function mitarbeiterListe(guild) {
    await guild.members.fetch();
    return [...(guild.roles.cache.get(config.mitarbeiterRolle)?.members.values() || [])].filter(m => !m.user.bot);
}

// DM an alle Mitarbeiter (im Test nur an den Aussteller)
async function rundschreiben(guild, text, test, testEmpfaengerId) {
    if (test) {
        try { (await guild.members.fetch(testEmpfaengerId)).send(`🧪 **TEST** – nur du bekommst diese Nachricht:\n\n${text}`).catch(() => {}); } catch { /* egal */ }
        return;
    }
    for (const m of await mitarbeiterListe(guild)) {
        m.send(text).catch(() => {});
        await wait(400);
    }
}

function paketText(e) {
    const z = [];
    if (e.pakete[3]) z.push(`3 Lose: **${geld(e.pakete[3])}**`);
    if (e.pakete[10]) z.push(`10 Lose: **${geld(e.pakete[10])}**`);
    if (e.pakete[20]) z.push(`20 Lose: **${geld(e.pakete[20])}**`);
    if (e.pakete.ueber) z.push(`Über 20 Lose: **${geld(e.pakete.ueber)}** pro Los`);
    return z.length ? z.join("\n") : "Keine Pakete – Einzelpreis";
}

function erwarteterPreis(e, n) {
    if (n > 20 && e.pakete.ueber) return n * e.pakete.ueber;
    if (e.pakete[n]) return e.pakete[n];
    return n * e.losPreis;
}

function eventEmbed(e, status) {
    return new EmbedBuilder()
        .setTitle(`🎟️ ${e.test ? "TEST: " : ""}${e.name}`)
        .setColor(status === "o" ? 0x2ecc71 : 0x7f8c8d)
        .setDescription(e.beschreibung || "​")
        .addFields(
            { name: "Status", value: status === "o" ? "🟢 Offen" : "🔴 Geschlossen", inline: true },
            { name: "Ende", value: `<t:${Math.floor(e.ende / 1000)}:F> (<t:${Math.floor(e.ende / 1000)}:R>)`, inline: true },
            { name: "Preis pro Los", value: geld(e.losPreis), inline: true },
            { name: "Provision", value: `${e.prov} % (der Verkäufer behält ${e.prov} %, der Rest wird abgegeben)`, inline: true },
            { name: "Pakete", value: paketText(e) }
        )
        .setFooter({ text: [EV, e.id, status, e.ende, e.test ? 1 : 0, e.losPreis, e.prov, e.pakete[3], e.pakete[10], e.pakete[20], e.pakete.ueber].join("|") });
}

async function oeffne(interaction, test) {

    if (!istBerechtigt(interaction.member)) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene bzw. das Eventmanagement.", ephemeral: true });
    }

    const ende = parseDatum(interaction.options.getString("ende"));
    if (!ende || ende.getTime() <= Date.now()) {
        return interaction.reply({ content: "❌ Bitte gib das Ende in der Zukunft an, Format `TT.MM.JJJJ` oder `TT.MM.JJJJ HH:MM`.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (await offenesEvent(guild, true)) {
        return interaction.editReply({ content: "❌ Es läuft bereits ein Event. Bitte erst mit `/event zu` schließen." });
    }

    const e = {
        id: Date.now().toString(36),
        name: interaction.options.getString("name"),
        beschreibung: interaction.options.getString("beschreibung") || "",
        ende: ende.getTime(),
        test,
        losPreis: interaction.options.getNumber("preis"),
        prov: interaction.options.getInteger("provision"),
        pakete: {
            3: interaction.options.getNumber("paket_3") || 0,
            10: interaction.options.getNumber("paket_10") || 0,
            20: interaction.options.getNumber("paket_20") || 0,
            ueber: interaction.options.getNumber("paket_ueber20") || 0
        }
    };

    const kanal = await kanalHolen(guild);

    const anleitung = new EmbedBuilder()
        .setTitle("📖 So verkaufst du Lose")
        .setColor(0x3498db)
        .setDescription(
            "1️⃣ Tippe `/lose` und hänge – wenn vorhanden – ein **Foto vom Ausweis** an.\n" +
            "2️⃣ Es öffnet sich ein Formular: **Name**, **Telefonnummer**, **Anzahl der Lose** und den **erhaltenen Betrag**.\n" +
            "   (Ohne Ausweis sind Name und Telefonnummer Pflicht. Der Ausweis ist aber von Vorteil!)\n" +
            "3️⃣ Der Bot vergibt automatisch die **Losnummern** (fortlaufend, z. B. 1–10, dann 11–13 …) und zeigt dir, **wie viel du behalten darfst** und **wie viel du abgeben musst**.\n\n" +
            "💵 Das Geld wird **ausschließlich bar** angenommen!");

    await kanal.send({
        content: test ? undefined : `<@&${config.mitarbeiterRolle}> Ein neues Event hat eröffnet! 🎉`,
        embeds: [eventEmbed(e, "o"), anleitung]
    });

    offenCache = { id: e.id, ende: e.ende, test };
    cacheZeit = Date.now();

    const dm =
        `🎟️ **Neues Event: ${e.name}**\nLospreis: ${geld(e.losPreis)} · Provision: ${e.prov} %\n` +
        `Ende: <t:${Math.floor(e.ende / 1000)}:F>\nVerkauf mit **/lose** – Details im Event-Kanal <#${E.kanal}>.`;
    rundschreiben(guild, dm, test, interaction.user.id);

    if (test) {
        try {
            await kanal.send({ embeds: [new EmbedBuilder().setColor(0x7f8c8d).setDescription("🧪 Der Testlauf wurde durchgeführt. Der Befehl `/eventtest` wird jetzt entfernt.").setFooter({ text: TESTDONE })] });
            const befehle = require("./commands.js").filter(c => c.name !== "eventtest");
            await guild.commands.set(befehle);
        } catch (error) {
            console.error("Test-Befehl konnte nicht entfernt werden:", error.message);
        }
    }

    return interaction.editReply({ content: `✅ ${test ? "Test-" : ""}Event **${e.name}** wurde eröffnet.${test ? " Es gab weder Ping noch DMs an Mitarbeiter – nur an dich. Probiere jetzt `/lose` und `/event zu` aus." : " Alle Mitarbeiter wurden benachrichtigt."}` });
}

async function schliesse(guild, e, wer, grund) {

    await e.msg.edit({ content: "", embeds: [eventEmbed(e, "z"), ...e.msg.embeds.slice(1)] });
    offenCache = null;
    cacheZeit = Date.now();

    const v = await verkaeufe(guild, e.id);
    const lose = v.reduce((x, s) => x + s.anzahl, 0);
    const umsatz = v.reduce((x, s) => x + s.betrag, 0);
    const prov = v.reduce((x, s) => x + s.behalten, 0);

    const pro = {};
    for (const s of v) {
        const p = pro[s.uid] || (pro[s.uid] = { lose: 0, betrag: 0, behalten: 0 });
        p.lose += s.anzahl; p.betrag += s.betrag; p.behalten += s.behalten;
    }
    const zeilen = Object.entries(pro).sort((a, b) => b[1].lose - a[1].lose)
        .map(([uid, p]) => `<@${uid}> – ${p.lose} Lose · ${geld(p.betrag)} · Provision ${geld(p.behalten)} · abzugeben ${geld(p.betrag - p.behalten)}`);

    const kanal = await kanalHolen(guild);
    await kanal.send({
        content: e.test ? undefined : `<@&${config.mitarbeiterRolle}>`,
        embeds: [new EmbedBuilder()
            .setTitle(`🏁 ${e.test ? "TEST: " : ""}Event beendet – ${e.name}`)
            .setColor(0xe74c3c)
            .setDescription(`${grund}\n\n` + (zeilen.join("\n").slice(0, 3000) || "Es wurden keine Lose verkauft."))
            .addFields(
                { name: "🎟️ Verkaufte Lose", value: String(lose), inline: true },
                { name: "💵 Umsatz", value: geld(umsatz), inline: true },
                { name: "🧾 Provisionen", value: geld(prov), inline: true },
                { name: "📥 An die Firma abzugeben", value: geld(umsatz - prov), inline: true })
            .setFooter({ text: `${EV}-ende|${e.id}` })
            .setTimestamp()]
    });

    rundschreiben(guild,
        `🏁 **Das Event „${e.name}“ ist beendet.** (${grund})\nVerkaufte Lose: ${lose} · Umsatz: ${geld(umsatz)}\nBitte gib offene Beträge, falls vorhanden, bei der Leitung ab.`,
        e.test, wer);
}

async function zu(interaction) {
    if (!istBerechtigt(interaction.member)) return interaction.reply({ content: "❌ Das darf nur die Leitungsebene bzw. das Eventmanagement.", ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    const e = await offenesEvent(interaction.guild, true);
    if (!e) return interaction.editReply({ content: "❌ Es läuft gerade kein Event." });
    await schliesse(interaction.guild, e, interaction.user.id, `Vorzeitig geschlossen von <@${interaction.user.id}>.`);
    return interaction.editReply({ content: "✅ Das Event wurde geschlossen." });
}

async function verlaengern(interaction) {
    if (!istBerechtigt(interaction.member)) return interaction.reply({ content: "❌ Das darf nur die Leitungsebene bzw. das Eventmanagement.", ephemeral: true });
    const ende = parseDatum(interaction.options.getString("ende"));
    if (!ende || ende.getTime() <= Date.now()) return interaction.reply({ content: "❌ Bitte gib ein Enddatum in der Zukunft an (`TT.MM.JJJJ HH:MM`).", ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    const e = await offenesEvent(interaction.guild, true);
    if (!e) return interaction.editReply({ content: "❌ Es läuft gerade kein Event." });
    e.ende = ende.getTime();
    await e.msg.edit({ embeds: [eventEmbed(e, "o"), ...e.msg.embeds.slice(1)] });
    offenCache = { id: e.id, ende: e.ende, test: e.test };
    return interaction.editReply({ content: `✅ Das Event läuft jetzt bis <t:${Math.floor(e.ende / 1000)}:F>.` });
}

async function handleBefehl(interaction) {
    const sub = interaction.options.getSubcommand();
    if (sub === "öffnen") return oeffne(interaction, false);
    if (sub === "zu") return zu(interaction);
    if (sub === "verlängern") return verlaengern(interaction);
}

// /lose
async function loseBefehl(interaction) {

    if (!interaction.member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das dürfen nur Mitarbeiter.", ephemeral: true });
    }

    const e = await offenesEvent(interaction.guild, true);
    if (!e) return interaction.reply({ content: "❌ Es läuft gerade kein Event.", ephemeral: true });

    const att = interaction.options.getAttachment("ausweis");
    if (att && !(att.contentType || "").startsWith("image/")) {
        return interaction.reply({ content: "❌ Der Ausweis muss ein Bild sein.", ephemeral: true });
    }

    const key = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    ausweise.set(key, { url: att ? att.url : null, name: att ? att.name : null, ts: Date.now() });
    for (const [k, v] of ausweise) if (Date.now() - v.ts > 30 * 60 * 1000) ausweise.delete(k);

    const feld = (id, label, stil, ph) => new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(stil).setRequired(true).setMaxLength(60).setPlaceholder(ph || ""));

    const modal = new ModalBuilder().setCustomId(`ev_lose|${key}`).setTitle(`Lose verkaufen – ${e.name}`.slice(0, 45))
        .addComponents(
            feld("name", "Name des Käufers", TextInputStyle.Short),
            feld("telefon", "Telefonnummer", TextInputStyle.Short),
            feld("anzahl", "Anzahl Lose", TextInputStyle.Short, "z. B. 20"),
            feld("betrag", "Erhaltener Betrag (bar)", TextInputStyle.Short, `Richtpreis pro Los: ${e.losPreis}`)
        );
    return interaction.showModal(modal);
}

async function handleKomponente(interaction) {

    if (!(interaction.isModalSubmit() && interaction.customId.startsWith("ev_lose|"))) return;

    const key = interaction.customId.split("|")[1];
    const aw = ausweise.get(key);
    const name = interaction.fields.getTextInputValue("name").trim();
    const telefon = interaction.fields.getTextInputValue("telefon").trim();
    const anzahl = parseInt(interaction.fields.getTextInputValue("anzahl").replace(/\D/g, ""), 10);
    const betrag = parseInt(interaction.fields.getTextInputValue("betrag").replace(/[^\d]/g, ""), 10);

    if (!name || !telefon) return interaction.reply({ content: "❌ Name und Telefonnummer sind Pflicht.", ephemeral: true });
    if (!anzahl || anzahl < 1 || anzahl > 10000) return interaction.reply({ content: "❌ Bitte gib eine gültige Anzahl an Losen an.", ephemeral: true });
    if (isNaN(betrag) || betrag < 0) return interaction.reply({ content: "❌ Bitte gib einen gültigen Betrag an.", ephemeral: true });

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const e = await offenesEvent(guild, true);
    if (!e) return interaction.editReply({ content: "❌ Das Event ist inzwischen beendet." });

    // Losnummern nacheinander vergeben (keine Doppelvergabe bei gleichzeitigen Verkäufen)
    const vorher = sperren.get(e.id) || Promise.resolve();
    let fertig;
    sperren.set(e.id, new Promise(r => { fertig = r; }));
    await vorher;

    try {
        const v = await verkaeufe(guild, e.id);
        const von = (v.length ? Math.max(...v.map(s => s.bis)) : 0) + 1;
        const bis = von + anzahl - 1;
        const behalten = Math.floor(betrag * e.prov / 100);
        const abgeben = betrag - behalten;
        const erwartet = erwarteterPreis(e, anzahl);

        const embed = new EmbedBuilder()
            .setTitle(`🎟️ Losverkauf ${e.test ? "(TEST) " : ""}– ${anzahl} Los${anzahl > 1 ? "e" : ""}`)
            .setColor(0x1abc9c)
            .addFields(
                { name: "Verkäufer", value: `<@${interaction.user.id}>`, inline: true },
                { name: "Käufer", value: name, inline: true },
                { name: "Telefon", value: telefon, inline: true },
                { name: "Losnummern", value: von === bis ? `**${von}**` : `**${von} – ${bis}**`, inline: true },
                { name: "Betrag (bar)", value: geld(betrag), inline: true },
                { name: "Ausweis", value: aw && aw.url ? "✅ Bild angehängt" : "⚠️ kein Ausweis", inline: true },
                { name: `Provision (${e.prov} %)`, value: `Behalten: **${geld(behalten)}**\nAbgeben: **${geld(abgeben)}**` }
            )
            .setFooter({ text: [LOS, e.id, interaction.user.id, von, bis, anzahl, betrag, behalten].join("|") })
            .setTimestamp();

        const files = [];
        if (aw && aw.url) {
            try {
                const res = await fetch(aw.url);
                const buf = Buffer.from(await res.arrayBuffer());
                const dateiname = `ausweis-${von}.${(aw.name || "png").split(".").pop()}`;
                files.push(new AttachmentBuilder(buf, { name: dateiname }));
                embed.setImage(`attachment://${dateiname}`);
            } catch (error) {
                console.error("Ausweisbild konnte nicht gespeichert werden:", error.message);
                embed.spliceFields(5, 1, { name: "Ausweis", value: "⚠️ Bild konnte nicht gespeichert werden", inline: true });
            }
        }

        const kanal = await kanalHolen(guild);
        await kanal.send({ embeds: [embed], files });

        ausweise.delete(key);

        let text =
            `✅ **${anzahl} Los${anzahl > 1 ? "e" : ""} verkauft** an ${name}\n` +
            `🎟️ Losnummern: **${von === bis ? von : `${von} – ${bis}`}**\n` +
            `💵 Erhalten: **${geld(betrag)}**\n` +
            `✅ Du behältst (${e.prov} %): **${geld(behalten)}**\n` +
            `📥 Du musst abgeben: **${geld(abgeben)}**`;
        if (erwartet !== betrag) text += `\n\n⚠️ Laut Preisliste wären ${geld(erwartet)} zu erwarten – bitte prüfe den Betrag.`;
        return interaction.editReply({ content: text });

    } catch (error) {
        console.error("Losverkauf fehlgeschlagen:", error.message);
        return interaction.editReply({ content: "❌ Der Verkauf konnte nicht gespeichert werden. Bitte versuche es erneut." });
    } finally {
        fertig();
    }
}

// jede Minute: Event automatisch beenden
async function tick(guild) {
    try {
        if (Date.now() - cacheZeit > 10 * 60 * 1000 || offenCache === undefined) await offenesEvent(guild, true);
        if (!offenCache || offenCache.ende > Date.now()) return;
        const e = await offenesEvent(guild, true);
        if (e && e.ende <= Date.now()) await schliesse(guild, e, config.leitungRolle, "Die Laufzeit ist abgelaufen.");
    } catch (error) {
        console.error("Event-Check fehlgeschlagen:", error.message);
    }
}

async function istTestErledigt(guild) {
    try {
        const kanal = await kanalHolen(guild);
        const msgs = await kanal.messages.fetch({ limit: 100 });
        return msgs.some(m => m.embeds[0]?.footer?.text === TESTDONE);
    } catch { return false; }
}

module.exports = { handleBefehl, loseBefehl, handleKomponente, tick, istTestErledigt, oeffne };
