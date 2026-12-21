const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");
const fahrtenbuch = require("./fahrtenbuch.js");

// ======================================================
// MONATS-AUSWERTUNG
//  - Fahrer des Monats  -> Top-Stempeluhr-Kanal (config.stundenTop3Kanal)
//  - Statistik gesamt   -> Leitungs-Kanal (config.berichte.kanal)
// Läuft automatisch am 1. eines Monats um 12 Uhr für den Vormonat (siehe index.js)
// und per /statistik. Marker im Footer verhindern Doppelposts.
// ======================================================

const ARTEN = { taxi: "🚕 Taxi", tour: "🗺️ Tour", limousine: "🎩 Limousine", bus: "🚌 Bus" };
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

const ok = id => id && id !== "HIER_KANAL_ID_EINTRAGEN";
const geld = n => n.toLocaleString("de-DE") + " $";
const zeit = min => `${Math.floor(min / 60)}h ${min % 60}m`;

// offset 0 = laufender Monat, -1 = Vormonat
function zeitraum(offset) {
    const j = new Date();
    const von = new Date(j.getFullYear(), j.getMonth() + offset, 1, 0, 0, 0, 0);
    const bis = new Date(j.getFullYear(), j.getMonth() + offset + 1, 1, 0, 0, 0, 0);
    return { von, bis, name: `${MONATE[von.getMonth()]} ${von.getFullYear()}`, key: `${von.getFullYear()}-${String(von.getMonth() + 1).padStart(2, "0")}` };
}

// Nachrichten eines Kanals im Zeitraum (neueste zuerst, blättert rückwärts)
async function holeBereich(kanal, von, bis, max = 3000) {
    const liste = [];
    let before;
    while (liste.length < max) {
        const batch = await kanal.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
        if (batch.size === 0) break;
        for (const m of batch.values()) {
            if (m.createdTimestamp >= von.getTime() && m.createdTimestamp < bis.getTime()) liste.push(m);
        }
        const aelteste = batch.last();
        before = aelteste.id;
        if (aelteste.createdTimestamp < von.getTime()) break;
    }
    return liste;
}

async function kanalHolen(guild, id) {
    if (!ok(id)) return null;
    try { return await guild.channels.fetch(id); } catch { return null; }
}

async function stundenProPerson(guild, d, z) {
    const kanal = await kanalHolen(guild, config.stempeluhrKanal);
    const minuten = {};
    let gesamt = 0;
    if (!kanal) return { minuten, gesamt };
    const msgs = await d.holeStempelNachrichten(kanal, z.von);
    await guild.members.fetch();
    for (const msg of msgs) {
        if (msg.createdTimestamp >= z.bis.getTime()) continue;
        const info = d.parseStempelNachricht(msg.embeds[0]);
        if (!info || info.typ !== "aus" || info.arbeitszeitMinuten === null) continue;
        const m = d.findeMitgliedNachName(guild, info.name);
        const key = m ? m.id : `name:${info.name}`;
        minuten[key] = (minuten[key] || 0) + info.arbeitszeitMinuten;
        gesamt += info.arbeitszeitMinuten;
    }
    try {
        const korrekturen = await require("./stempelkorrektur.js").minutenImZeitraum(guild, z.von.getTime(), z.bis.getTime());
        for (const [uid, min] of Object.entries(korrekturen)) {
            const alt = minuten[uid] || 0;
            const neu = Math.max(0, alt + min);
            minuten[uid] = neu;
            gesamt += neu - alt;
        }
    } catch (error) {
        console.error("Stempeluhr-Korrekturen (Monat):", error.message);
    }
    return { minuten, gesamt };
}

function nenne(key) {
    return key.startsWith("name:") ? key.slice(5) : `<@${key}>`;
}

async function fahrtenImMonat(guild, z) {
    await fahrtenbuch.lade(guild);
    return fahrtenbuch.alleFahrten().filter(t => t.status !== "D" && t.ts >= z.von.getTime() && t.ts < z.bis.getTime());
}

async function markerDa(kanal, guild, marker) {
    const letzte = await kanal.messages.fetch({ limit: 30 });
    return letzte.some(m => m.author.id === guild.client.user.id && m.embeds[0]?.footer?.text === marker);
}


// ---------- Fahrer des Monats ----------
async function posteFahrerDesMonats(guild, d, offset = -1, erzwingen = false) {
    try {
        const kanal = await kanalHolen(guild, config.stundenTop3Kanal);
        if (!kanal) return false;
        const z = zeitraum(offset);
        const marker = `diamond-taxi-fahrer-des-monats-${z.key}`;
        if (!erzwingen && await markerDa(kanal, guild, marker)) return false;

        const fahrten = await fahrtenImMonat(guild, z);
        const proUser = {};
        for (const t of fahrten) {
            const u = proUser[t.uid] || (proUser[t.uid] = { gesamt: 0, taxi: 0, tour: 0, limousine: 0, bus: 0 });
            u.gesamt++; u[t.art]++;
        }
        const { minuten } = await stundenProPerson(guild, d, z);
        const rang = Object.entries(proUser)
            .sort((a, b) => b[1].gesamt - a[1].gesamt || (minuten[b[0]] || 0) - (minuten[a[0]] || 0))
            .slice(0, 3);
        if (rang.length === 0) return false;

        const med = ["🥇", "🥈", "🥉"];
        const [siegerId, s] = rang[0];
        const embed = new EmbedBuilder()
            .setTitle(`👑 Fahrer des Monats – ${z.name}`)
            .setColor(0xf1c40f)
            .setDescription(
                `Der Fahrer des Monats ist <@${siegerId}>! 🎉\n` +
                `**${s.gesamt}** Fahrten und **${zeit(minuten[siegerId] || 0)}** im Dienst – vielen Dank für deinen Einsatz! 💎\n\n` +
                rang.map(([uid, u], i) =>
                    `${med[i]} <@${uid}> – **${u.gesamt}** Fahrten (${Object.keys(ARTEN).map(k => `${ARTEN[k].split(" ")[0]} ${u[k]}`).join(" · ")}) · ${zeit(minuten[uid] || 0)}`
                ).join("\n"))
            .setFooter({ text: marker })
            .setTimestamp();

        await kanal.send({ content: `<@${siegerId}>`, embeds: [embed] });
        try { (await guild.members.fetch(siegerId)).send(`👑 Glückwunsch! Du bist **Fahrer des Monats (${z.name})** bei Diamond Taxi! 💎`).catch(() => {}); } catch { /* egal */ }
        return true;
    } catch (error) {
        console.error("Fahrer des Monats fehlgeschlagen:", error.message);
        return false;
    }
}


// ---------- Statistik ----------
async function posteStatistik(guild, d, offset = -1, erzwingen = false) {
    try {
        const kanal = await kanalHolen(guild, config.berichte && config.berichte.kanal);
        if (!kanal) return false;
        const z = zeitraum(offset);
        const marker = `diamond-taxi-statistik-${z.key}`;
        if (!erzwingen && await markerDa(kanal, guild, marker)) return false;

        // Stunden
        const { minuten, gesamt } = await stundenProPerson(guild, d, z);
        const top5 = Object.entries(minuten).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const aktive = Object.values(minuten).filter(m => m >= config.berichte.mindestStunden * 60 * 4).length;

        // Fahrten
        let fahrtenText = "nicht verfügbar";
        let topFahrer = "–";
        try {
            const f = await fahrtenImMonat(guild, z);
            const pro = { taxi: 0, tour: 0, limousine: 0, bus: 0 };
            let bonus = 0, abgabe = 0, preis = 0;
            const user = {};
            for (const t of f) {
                pro[t.art]++; bonus += t.bonus || 0; abgabe += t.abgabe || 0; preis += t.preis || 0;
                user[t.uid] = (user[t.uid] || 0) + 1;
            }
            fahrtenText = `**${f.length}** Fahrten gesamt\n` +
                Object.keys(ARTEN).map(k => `${ARTEN[k]}: **${pro[k]}**`).join(" · ") +
                `\n🎩 Limousinen-Umsatz: ${geld(preis)} (Abgabe ${geld(abgabe)})\n💰 Ausgezahlte Boni: ${geld(bonus)}`;
            const t5 = Object.entries(user).sort((a, b) => b[1] - a[1]).slice(0, 5);
            topFahrer = t5.length ? t5.map(([u, n], i) => `${i + 1}. <@${u}> – ${n}`).join("\n") : "–";
        } catch (e) { console.error("Statistik Fahrten:", e.message); }

        // Sanktionen
        let sankText = "nicht verfügbar";
        try {
            const sk = await kanalHolen(guild, config.sanktionsKanal);
            if (sk) {
                const msgs = (await holeBereich(sk, z.von, z.bis)).filter(m => m.author.id === guild.client.user.id);
                let n = 0, summe = 0, offen = 0, bezahlt = 0, strikes = 0, kuend = 0;
                for (const m of msgs) {
                    const e = m.embeds[0];
                    const fm = /^diamond-taxi-sanktion-(offen|bezahlt|ohne)-\d+-\d+(?:\|([^|]*)\|(\d+)(\|K)?)?$/.exec(e?.footer?.text || "");
                    if (!fm) continue;
                    n++;
                    if (fm[1] === "offen") offen++; else if (fm[1] === "bezahlt") bezahlt++;
                    strikes += fm[3] ? parseInt(fm[3], 10) : 0;
                    if (fm[4]) kuend++;
                    summe += parseInt((e.fields.find(f => f.name === "Gesamtbetrag")?.value || "0").replace(/[^0-9]/g, ""), 10) || 0;
                }
                sankText = `**${n}** Sanktionen (${geld(summe)})\n✅ bezahlt: ${bezahlt} · ⏳ offen: ${offen}\n🚫 Strikes vergeben: ${strikes} · Kündigungen durch Strikes: ${kuend}`;
            }
        } catch (e) { console.error("Statistik Sanktionen:", e.message); }

        // Aufträge
        let auftraege = "nicht verfügbar";
        try {
            const k = await kanalHolen(guild, config.auftragsbuch && config.auftragsbuch.logKanal);
            if (k) auftraege = `**${(await holeBereich(k, z.von, z.bis)).filter(m => m.author.id === guild.client.user.id).length}** Aufträge eingetragen`;
        } catch (e) { console.error("Statistik Aufträge:", e.message); }

        // Casino
        let casino = "nicht verfügbar";
        try {
            const k = await kanalHolen(guild, config.fahrtenbuch.sonderzahlungKanal);
            if (k) {
                let summe = 0, tage = 0;
                for (const m of await holeBereich(k, z.von, z.bis)) {
                    const p = (m.embeds[0]?.footer?.text || "").split("|");
                    if (p[0] !== "diamond-taxi-koop-pay" || !p[2]) continue;
                    tage++;
                    for (const e of p[2].split(",")) summe += parseInt(e.split(":")[1], 10) || 0;
                }
                casino = `**${tage}** Casino-Einsätze · ${geld(summe)} ausgezahlt`;
            }
        } catch (e) { console.error("Statistik Casino:", e.message); }

        // Hausverbote + Abmeldungen
        let hv = "–", ab = "–";
        try {
            const k = await kanalHolen(guild, config.hausverbot && config.hausverbot.kanal);
            if (k) hv = `**${(await holeBereich(k, z.von, z.bis)).filter(m => (m.embeds[0]?.footer?.text || "").startsWith("diamond-taxi-hausverbot")).length}** neue Hausverbote`;
        } catch (e) { console.error("Statistik Hausverbot:", e.message); }
        try {
            const k = await kanalHolen(guild, config.abmeldung && config.abmeldung.archivKanal);
            if (k) ab = `**${(await holeBereich(k, z.von, z.bis)).filter(m => (m.embeds[0]?.footer?.text || "").startsWith("diamond-taxi-abmeldearchiv")).length}** Abmeldungen`;
        } catch (e) { console.error("Statistik Abmeldungen:", e.message); }

        const mitarbeiter = guild.roles.cache.get(config.mitarbeiterRolle)?.members.size || 0;

        const embed = new EmbedBuilder()
            .setTitle(`📈 Monatsstatistik – ${z.name}`)
            .setColor(0x1abc9c)
            .addFields(
                { name: "👥 Team", value: `${mitarbeiter} Mitarbeiter · Gesamtarbeitszeit **${zeit(gesamt)}**` },
                { name: "⏱️ Top 5 – meiste Stunden", value: top5.length ? top5.map(([k, m], i) => `${i + 1}. ${nenne(k)} – **${zeit(m)}**`).join("\n") : "–" },
                { name: "🚖 Fahrten", value: fahrtenText },
                { name: "🏁 Top 5 – meiste Fahrten", value: topFahrer },
                { name: "📦 Aufträge", value: auftraege, inline: true },
                { name: "🎰 Casino-Kooperation", value: casino, inline: true },
                { name: "⚖️ Sanktionen", value: sankText },
                { name: "🚷 Hausverbote", value: hv, inline: true },
                { name: "🏖️ Abmeldungen", value: ab, inline: true }
            )
            .setFooter({ text: marker })
            .setTimestamp();

        await kanal.send({ embeds: [embed] });
        return true;
    } catch (error) {
        console.error("Statistik fehlgeschlagen:", error.message);
        return false;
    }
}


// /statistik (Leitung)
async function handleBefehl(interaction, d) {
    const leitung = [config.leitungRolle, ...config.leitungsebene].some(id => interaction.member.roles.cache.has(id));
    if (!leitung) return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    const offset = interaction.options.getString("zeitraum") === "laufend" ? 0 : -1;
    const a = await posteStatistik(interaction.guild, d, offset, true);
    const b = await posteFahrerDesMonats(interaction.guild, d, offset, true);
    return interaction.editReply({ content: `${a ? "✅ Statistik gepostet" : "⚠️ Statistik nicht gepostet"} · ${b ? "✅ Fahrer des Monats gepostet" : "⚠️ Fahrer des Monats nicht gepostet (keine Fahrten?)"}` });
}

module.exports = { posteFahrerDesMonats, posteStatistik, handleBefehl };
