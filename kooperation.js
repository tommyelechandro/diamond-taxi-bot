const {
    EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder
} = require("discord.js");
const config = require("./config.js");
const syslog = require("./syslog.js");

// ======================================================
// KOOPERATION (z. B. Diamond Casino)
// Jeden Einsatztag postet der Bot um (Beginn - 30 Min.) eine Anmelde-Nachricht mit Buttons.
// Plätze: Limousine, Taxi 1, Taxi 2 – in halben Stunden buchbar.
// Alle 30 Min. kommt eine DM "Bist du noch vor Ort?" (Bestätigen). Pro bestätigtem Block gibt es Bonus.
//
// Speicher (keine Datenbank): Footer der Tages-Nachricht
//   diamond-taxi-koop|<YYYY-MM-DD>|<plätze>|<alarme>
//   plätze: pro Platz eine Gruppe (";"), pro Block ein Eintrag (","): "-" = frei, sonst <userId><Flag>
//   Flag: B = gebucht, Q = Anwesenheit abgefragt, C = bestätigt
// ======================================================

const c = config.kooperation;
const PREFIX = "diamond-taxi-koop";
const MIN = 60 * 1000;
const BL = (c.endeStunde - c.startStunde) * 2;       // Anzahl halber Stunden

const states = new Map();                           // date -> state
let kette = Promise.resolve();
let laeuft = false;
let fehlerBis = 0;

function sperre(fn) {
    const p = kette.then(() => fn());
    kette = p.catch(() => {});
    return p;
}

function kanalOK() {
    return c.kanal && c.kanal !== "HIER_KANAL_ID_EINTRAGEN";
}

const p2 = n => String(n).padStart(2, "0");
const datumString = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function blockStart(date, b) {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d, c.startStunde, b * 30, 0).getTime();
}

function zt(b) {
    const min = c.startStunde * 60 + b * 30;
    return `${p2(Math.floor(min / 60))}:${p2(min % 60)}`;
}

function leereSeats() {
    return c.plaetze.map(() => Array(BL).fill(null));
}

function serialisiere(st) {
    return [PREFIX, st.date, st.seats.map(r => r.map(x => x ? x.uid + x.f : "-").join(",")).join(";"), [...st.alarme].join(",")].join("|");
}

function parseFooter(text) {

    const p = (text || "").split("|");
    if (p[0] !== PREFIX || p.length < 3) return null;

    return {
        date: p[1],
        seats: p[2].split(";").map(r => r.split(",").map(x => x === "-" ? null : { uid: x.slice(0, -1), f: x.slice(-1) })),
        alarme: new Set((p[3] || "").split(",").filter(Boolean))
    };
}


// ---------- Darstellung ----------

function seatZeilen(st) {

    return c.plaetze.map((pl, si) => {

        const segs = [];
        let b = 0;

        while (b < BL) {
            const u = st.seats[si][b]?.uid || null;
            let e = b;
            while (e + 1 < BL && (st.seats[si][e + 1]?.uid || null) === u) e++;
            segs.push({ u, b, e });
            b = e + 1;
        }

        const zeilen = segs.map(s =>
            `└ ${zt(s.b)}–${zt(s.e + 1)} · ` +
            (s.u ? `✅ ${pl.key === "L" ? "Limousine bereits besetzt von" : "besetzt von"} <@${s.u}>` : "⚪ **frei**")
        );

        return `${pl.emoji} **${pl.name}**\n${zeilen.join("\n")}`;
    }).join("\n\n");
}

function baueEmbed(st) {

    const [y, m, d] = st.date.split("-");

    return new EmbedBuilder()
        .setTitle(`💎 ${c.name} – Kooperation ${d}.${m}.${y}`)
        .setColor(st.fertig ? 0x95a5a6 : 0x9b59b6)
        .setDescription(
            `🕗 **${zt(0)} – ${zt(BL)} Uhr**\n` +
            `Wir stellen **1 Limousine und 1–2 Taxis** (mindestens Limousine + 1 Taxi, 3 Fahrzeuge sind optimal).\n\n` +
            seatZeilen(st) +
            `\n\n💰 Für jede **bestätigte halbe Stunde** gibt es **${c.bonusProBlock.toLocaleString("de-DE")} $** extra.\n` +
            `✅ Alle 30 Minuten kommt eine DM – bestätige, dass du noch vor Ort bist. Ohne Bestätigung wirst du ausgetragen.`
        )
        .setFooter({ text: serialisiere(st) });
}

function buttons(st) {

    if (st.fertig) return [];

    return [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ko_buch|L").setLabel("Limousine buchen").setEmoji("🎩").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("ko_buch|T").setLabel("Taxi buchen").setEmoji("🚕").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("ko_aus").setLabel("Austragen").setEmoji("🚪").setStyle(ButtonStyle.Secondary)
    )];
}

async function speichere(st) {
    if (!st.msg) return;
    await st.msg.edit({ embeds: [baueEmbed(st)], components: buttons(st) });
}


// ---------- State laden ----------

async function ladeState(guild, date, erstelle) {

    if (states.has(date)) return states.get(date);

    const kanal = await guild.channels.fetch(c.kanal);
    const msgs = await kanal.messages.fetch({ limit: 50 });

    const msg = [...msgs.values()].find(m =>
        m.author.id === guild.client.user.id && (m.embeds[0]?.footer?.text || "").startsWith(`${PREFIX}|${date}|`));

    if (msg) {
        const f = parseFooter(msg.embeds[0].footer.text);
        const st = { date, msg, seats: f.seats, alarme: f.alarme, fragen: {}, fertig: f.alarme.has("z") };
        states.set(date, st);
        return st;
    }

    if (!erstelle) return null;

    const st = { date, msg: null, seats: leereSeats(), alarme: new Set(), fragen: {}, fertig: false };

    st.msg = await kanal.send({
        content: `<@&${c.rolle}> Die Kooperation mit dem **${c.name}** beginnt in **${c.vorlaufMinuten} Minuten**! ` +
            `Wir bitten euch, euch hier einzutragen – wir brauchen **2 bis 3 Leute**.`,
        embeds: [baueEmbed(st)],
        components: buttons(st)
    });

    states.set(date, st);
    return st;
}


// ---------- Hilfen für Buchungen ----------

function seatsDesTyps(typ) {
    return c.plaetze.map((p, i) => ({ p, i })).filter(x => x.p.key.startsWith(typ));
}

function nutzerFrei(st, uid, b0, b1) {
    for (let b = b0; b <= b1; b++) {
        if (st.seats.some(r => r[b]?.uid === uid)) return false;
    }
    return true;
}

function freierSeat(st, typ, b0, b1) {
    return seatsDesTyps(typ).find(({ i }) => {
        for (let b = b0; b <= b1; b++) if (st.seats[i][b]) return false;
        return true;
    });
}


// ---------- Komponenten ----------

async function handleKomponente(interaction) {

    const id = interaction.customId;
    const guild = interaction.client.guilds.cache.get(config.serverId);

    // DM: Anwesenheit bestätigen
    if (id.startsWith("ko_ok|")) {

        const [, date, bText] = id.split("|");
        const b = Number(bText);

        return sperre(async () => {

            const st = await ladeState(guild, date, false);
            const e = st?.seats.map(r => r[b]).find(x => x && x.uid === interaction.user.id);

            if (!e) {
                return interaction.update({ content: "⚠️ Du bist für diesen Block nicht mehr eingetragen (zu spät bestätigt).", components: [] });
            }

            if (e.f === "C") return interaction.update({ content: "✅ Schon bestätigt.", components: [] });

            e.f = "C";
            await speichere(st);

            return interaction.update({
                content: `✅ **Bestätigt!** ${zt(b)}–${zt(b + 1)} Uhr: +${c.bonusProBlock.toLocaleString("de-DE")} $`,
                components: []
            });
        });
    }

    if (!interaction.member?.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das ist nur für Mitarbeiter.", ephemeral: true });
    }

    const date = (interaction.message.embeds[0]?.footer?.text || "").split("|")[1];
    const jetzt = Date.now();

    // Platz auswählen: Start
    if (id.startsWith("ko_buch|")) {

        const typ = id.split("|")[1];

        return sperre(async () => {

            const st = await ladeState(guild, date, false);
            if (!st || st.fertig) return interaction.reply({ content: "❌ Diese Kooperation ist beendet.", ephemeral: true });

            const optionen = [];

            for (let b = 0; b < BL; b++) {
                if (blockStart(date, b) + 30 * MIN <= jetzt) continue;
                if (!nutzerFrei(st, interaction.user.id, b, b)) continue;
                if (!freierSeat(st, typ, b, b)) continue;
                optionen.push({ label: `ab ${zt(b)} Uhr`, value: String(b) });
            }

            if (optionen.length === 0) {
                return interaction.reply({ content: "❌ Für diesen Platz gibt es keine freien Zeiten mehr.", ephemeral: true });
            }

            return interaction.reply({
                content: `${typ === "L" ? "🎩 **Limousine**" : "🚕 **Taxi**"} – **Ab wann** bist du dabei?`,
                components: [new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder().setCustomId(`ko_von|${typ}|${date}`).setPlaceholder("Startzeit wählen").addOptions(optionen))],
                ephemeral: true
            });
        });
    }

    // Ende auswählen
    if (id.startsWith("ko_von|")) {

        const [, typ, d] = id.split("|");
        const start = Number(interaction.values[0]);

        return sperre(async () => {

            const st = await ladeState(guild, d, false);
            if (!st || st.fertig) return interaction.update({ content: "❌ Diese Kooperation ist beendet.", components: [] });

            const optionen = [];

            for (let e = start; e < BL; e++) {
                if (!nutzerFrei(st, interaction.user.id, start, e) || !freierSeat(st, typ, start, e)) break;
                optionen.push({ label: `bis ${zt(e + 1)} Uhr (${((e - start + 1) / 2).toString().replace(".", ",")} Std.)`, value: String(e) });
            }

            return interaction.update({
                content: `Ab **${zt(start)} Uhr** – **bis wann** bleibst du?`,
                components: [new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder().setCustomId(`ko_bis|${typ}|${d}|${start}`).setPlaceholder("Endzeit wählen").addOptions(optionen))]
            });
        });
    }

    // Buchen
    if (id.startsWith("ko_bis|")) {

        const [, typ, d, startText] = id.split("|");
        const start = Number(startText);
        const ende = Number(interaction.values[0]);

        return sperre(async () => {

            const st = await ladeState(guild, d, false);
            if (!st || st.fertig) return interaction.update({ content: "❌ Diese Kooperation ist beendet.", components: [] });

            const seat = nutzerFrei(st, interaction.user.id, start, ende) ? freierSeat(st, typ, start, ende) : null;

            if (!seat) {
                return interaction.update({ content: "❌ Der Platz wurde gerade vergeben. Bitte nochmal versuchen.", components: [] });
            }

            for (let b = start; b <= ende; b++) st.seats[seat.i][b] = { uid: interaction.user.id, f: "B" };

            await speichere(st);

            return interaction.update({
                content: `✅ Eingetragen: ${seat.p.emoji} **${seat.p.name}** von **${zt(start)}** bis **${zt(ende + 1)} Uhr**. ` +
                    `Alle 30 Minuten bekommst du eine DM zur Bestätigung.`,
                components: []
            });
        });
    }

    // Austragen
    if (id === "ko_aus") {

        return sperre(async () => {

            const st = await ladeState(guild, date, false);
            if (!st || st.fertig) return interaction.reply({ content: "❌ Diese Kooperation ist beendet.", ephemeral: true });

            let n = 0;

            for (const reihe of st.seats) {
                for (let b = 0; b < BL; b++) {
                    const e = reihe[b];
                    if (e && e.uid === interaction.user.id && e.f !== "C" && blockStart(date, b) + 30 * MIN > jetzt) {
                        reihe[b] = null;
                        n++;
                    }
                }
            }

            if (n === 0) return interaction.reply({ content: "ℹ️ Du bist für keine kommenden Zeiten eingetragen.", ephemeral: true });

            await speichere(st);

            return interaction.reply({ content: `✅ Du wurdest aus ${n} halber(n) Stunde(n) ausgetragen. Bereits bestätigte Zeiten bleiben bezahlt.`, ephemeral: true });
        });
    }
}


// ---------- Automatik (alle 5 Sekunden, damit es pünktlich ist) ----------

async function dmSenden(guild, uid, nachricht) {
    try {
        const user = await guild.client.users.fetch(uid);
        return await user.send(nachricht);
    } catch (error) {
        return null;
    }
}

async function alarm(guild, st, key, text) {

    if (st.alarme.has(key)) return;
    st.alarme.add(key);

    const kanal = await guild.channels.fetch(c.kanal);
    await kanal.send({ content: `<@&${c.rolle}> ${text}` });
}

const fruehEnde = new Map();      // Datum -> früheres Ende (ms), gesetzt durch /casino zu

// /casino zu [uhrzeit]: Casino schließt früher - bezahlt werden nur die bis dahin bestätigten Zeiten
async function schliesse(interaction) {

    if (!interaction.member.roles.cache.has(config.mitarbeiterRolle)) {
        return interaction.reply({ content: "❌ Das dürfen nur Mitarbeiter.", ephemeral: true });
    }

    const jetzt = new Date();
    const date = datumString(jetzt);
    const startTs = blockStart(date, 0);
    const endTs = startTs + BL * 30 * MIN;

    if (!c.tage.includes(jetzt.getDay())) return interaction.reply({ content: "❌ Heute gibt es keine Casino-Kooperation.", ephemeral: true });

    let ende = jetzt.getTime();
    const eingabe = interaction.options.getString("uhrzeit");

    if (eingabe) {
        const m = /^(\d{1,2})[:.](\d{2})$/.exec(eingabe.trim());
        if (!m) return interaction.reply({ content: "❌ Bitte die Uhrzeit als HH:MM angeben, z. B. 21:00.", ephemeral: true });
        const d = new Date(jetzt); d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
        ende = d.getTime();
    }

    if (ende > endTs) ende = endTs;
    if (ende < startTs) return interaction.reply({ content: "❌ Die Kooperation hat noch nicht begonnen.", ephemeral: true });

    await interaction.deferReply({ ephemeral: true });

    const st = await ladeState(interaction.guild, date, false);
    if (!st) return interaction.editReply({ content: "❌ Für heute gibt es keine Kooperation." });
    if (st.fertig) return interaction.editReply({ content: "❌ Die Kooperation ist schon abgeschlossen." });

    fruehEnde.set(date, ende);
    fehlerBis = 0;
    tick(interaction.client);

    const uhr = new Date(ende).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    return interaction.editReply({ content: `✅ Das Casino wurde um **${uhr} Uhr** geschlossen. Gezählt werden nur bestätigte Zeiten bis dahin, die Auszahlung wird jetzt erstellt.` });
}


async function tick(client) {

    if (!kanalOK() || laeuft || Date.now() < fehlerBis) return;

    const jetzt = new Date();
    const date = datumString(jetzt);

    if (!c.tage.includes(jetzt.getDay())) return;

    const startTs = blockStart(date, 0);
    const endTs = startTs + BL * 30 * MIN;
    const now = jetzt.getTime();

    // Nachricht gerne ein paar Sekunden VOR 19:30, nie danach
    if (now < startTs - c.vorlaufMinuten * MIN - 15000 || now > endTs + 30 * MIN) return;

    const guild = client.guilds.cache.get(config.serverId);
    if (!guild) return;

    laeuft = true;

    try {

        await sperre(async () => {

            const st = await ladeState(guild, date, now < endTs);
            if (!st) return;

            let geaendert = false;
            const wirklichesEnde = Math.min(endTs, fruehEnde.get(date) || endTs);

            if (!st.fertig && now < wirklichesEnde) {

                const deckung = (c.deckungBisStunde - c.startStunde) * 2;           // Blöcke, die immer besetzt sein müssen
                // Ausreichend besetzt = mindestens 1 Limousine UND 1 Taxi (das 3. Fahrzeug ist optional)
                const besetzt = (b, typ) => st.seats.some((r, i) => c.plaetze[i].key.startsWith(typ) && r[b]);
                const belegt = b => besetzt(b, "L") && besetzt(b, "T");
                const fehlt = b => [!besetzt(b, "L") && "eine **Limousine**", !besetzt(b, "T") && "ein **Taxi**"].filter(Boolean).join(" und ");

                // Vor dem Start: Erinnerung, falls für den Beginn noch niemand eingetragen ist
                for (const [key, minVor] of [["r1", 15], ["r2", 5]]) {
                    if (now >= startTs - minVor * MIN && now < startTs && !belegt(0) && !st.alarme.has(key)) {
                        await alarm(guild, st, key, `⚠️ Die Kooperation beginnt um **${zt(0)} Uhr** und es fehlt noch ${fehlt(0)}! Bitte tragt euch ein.`);
                        geaendert = true;
                    }
                }

                // Lücken in den Pflichtzeiten (genau 30 Min. vorher; wer geht, wird erwähnt)
                for (let b = 0; b < deckung; b++) {

                    if (b === 0) {
                        if (now >= startTs && now < startTs + 30 * MIN && !belegt(0) && !st.alarme.has("a0")) {
                            await alarm(guild, st, "a0", `⚠️ Die Kooperation läuft bereits und es fehlt noch ${fehlt(0)}! Wir brauchen dringend Fahrer.`);
                            geaendert = true;
                        }
                        continue;
                    }

                    const t = blockStart(date, b);

                    if (now >= t - 30 * MIN && now < t + 30 * MIN && !belegt(b) && !st.alarme.has("a" + b)) {

                        const gehen = [...new Set(st.seats.map(r => r[b - 1]?.uid).filter(Boolean))];

                        await alarm(guild, st, "a" + b,
                            `⚠️ Ab **${zt(b)} Uhr** fehlt noch ${fehlt(b)}!` +
                            (gehen.length ? ` ${gehen.map(u => `<@${u}>`).join(", ")} ist um ${zt(b)} Uhr fertig – wir brauchen noch einen anderen Fahrer, der übernimmt.` : ""));
                        geaendert = true;
                    }
                }

                // Anwesenheits-Abfrage pro halbe Stunde
                for (let b = 0; b < BL; b++) {

                    const bs = blockStart(date, b);
                    if (now < bs || now >= bs + 30 * MIN) continue;

                    for (const reihe of st.seats) {

                        const e = reihe[b];
                        if (!e || e.f !== "B") continue;

                        const sent = await dmSenden(guild, e.uid, {
                            content:
                                `💎 **${c.name}** – ${zt(b)}–${zt(b + 1)} Uhr\nBist du **noch vor Ort**? Bitte innerhalb von ${c.bestaetigungMinuten} Minuten bestätigen, ` +
                                `sonst wirst du ausgetragen.`,
                            components: [new ActionRowBuilder().addComponents(
                                new ButtonBuilder().setCustomId(`ko_ok|${date}|${b}`).setLabel("Ja, ich bin noch da").setEmoji("✅").setStyle(ButtonStyle.Success))]
                        });

                        e.f = "Q";
                        st.fragen[`${e.uid}|${b}`] = now;
                        geaendert = true;

                        if (!sent) st.fragen[`${e.uid}|${b}`] = now - c.bestaetigungMinuten * MIN;   // DMs zu -> sofort abgelaufen
                    }
                }

                // Nicht bestätigt -> austragen (alle kommenden Blöcke)
                for (let b = 0; b < BL; b++) {
                    for (const reihe of st.seats) {

                        const e = reihe[b];
                        if (!e || e.f !== "Q") continue;

                        const key = `${e.uid}|${b}`;
                        if (!st.fragen[key]) st.fragen[key] = now;           // nach Neustart: Frist neu starten

                        if (now < st.fragen[key] + c.bestaetigungMinuten * MIN) continue;

                        const uid = e.uid;

                        for (const r of st.seats) {
                            for (let k = b; k < BL; k++) if (r[k] && r[k].uid === uid && r[k].f !== "C") r[k] = null;
                        }

                        geaendert = true;

                        await dmSenden(guild, uid,
                            `🚪 Du hast die Anwesenheit nicht bestätigt und wurdest bei **${c.name}** **ausgetragen**. ` +
                            `Bezahlt werden nur die bis dahin bestätigten Zeiten.`);
                    }
                }
            }

            // Ende: Auszahlung berechnen
            if (!st.fertig && now >= wirklichesEnde) {

                const summe = {};

                // nur Blöcke, die vor dem (evtl. früheren) Ende komplett vorbei sind
                for (const r of st.seats) r.forEach((e, b) => {
                    if (e && e.f === "C" && blockStart(date, b) + 30 * MIN <= wirklichesEnde) summe[e.uid] = (summe[e.uid] || 0) + 1;
                });

                const uids = Object.keys(summe);

                for (const uid of uids) {
                    await dmSenden(guild, uid,
                        `💎 **${c.name} – Feierabend!**\nDu warst **${summe[uid]}** bestätigte halbe Stunde(n) vor Ort (${(summe[uid] / 2).toString().replace(".", ",")} Std.) ` +
                        `und bekommst dafür **${(summe[uid] * c.bonusProBlock).toLocaleString("de-DE")} $**.\n` +
                        `Die Auszahlung kommt mit der Wochenauszahlung am Sonntag um 15 Uhr.`);
                }

                let gespeichert = false;

                try {
                    const sonder = await guild.channels.fetch(config.fahrtenbuch.sonderzahlungKanal);

                    await sonder.send({
                        embeds: [new EmbedBuilder()
                            .setTitle(`💎 ${c.name} – Fahrten & Sonderzahlung`)
                            .setColor(0x9b59b6)
                            .setDescription(
                                (uids.length
                                    ? uids.sort((a, b) => summe[b] - summe[a]).map(u =>
                                        `<@${u}> – ${summe[u]} × 30 Min. → **${(summe[u] * c.bonusProBlock).toLocaleString("de-DE")} $**`).join("\n")
                                    : "Niemand war bestätigt vor Ort.") +
                                `\n\n💰 Gesamt: **${(uids.reduce((a, u) => a + summe[u], 0) * c.bonusProBlock).toLocaleString("de-DE")} $**\n` +
                                `Wird am Sonntag mit der Wochenauszahlung ausgezahlt.`)
                            .setFooter({ text: `diamond-taxi-koop-pay|${date}|${uids.map(u => `${u}:${summe[u]}`).join(",")}` })
                            .setTimestamp()]
                    });

                    gespeichert = true;
                } catch (error) {
                    syslog.log(guild, "Kooperation: Sonderzahlungs-Log fehlgeschlagen", error.message);
                }

                st.alarme.add("z");
                st.fertig = true;
                geaendert = true;

                // Nach Feierabend alle Bot-Nachrichten der Kooperation im Kanal löschen
                // (nur wenn die Auszahlungsdaten sicher im Sonderzahlungs-Kanal stehen)
                if (gespeichert) {
                    try {
                        const kanal = await guild.channels.fetch(c.kanal);
                        const msgs = await kanal.messages.fetch({ limit: 100 });

                        for (const m of msgs.values()) {
                            if (m.author.id === guild.client.user.id && m.createdTimestamp >= startTs - 60 * MIN) {
                                await m.delete().catch(() => {});
                            }
                        }

                        st.msg = null;
                        geaendert = false;
                    } catch (error) {
                        console.error("Kooperation: Aufräumen fehlgeschlagen:", error.message);
                    }
                }
            }

            if (geaendert) await speichere(st);
        });

        fehlerBis = 0;

    } catch (error) {

        console.error("Kooperation-Tick fehlgeschlagen:", error.message);
        fehlerBis = Date.now() + 30000;

        const guild = client.guilds.cache.get(config.serverId);
        if (guild) syslog.log(guild, "Kooperation fehlgeschlagen", error.stack || error.message);

    } finally {
        laeuft = false;
    }
}


// Für die Wochen-Auszahlung: bestätigte Blöcke je Person im Zeitraum
// (gelesen aus den Sonderzahlungs-Einträgen, die der Bot nach Feierabend schreibt)
async function berechneCasino(guild, vonMs, bisMs) {

    const summe = {};

    const id = config.fahrtenbuch.sonderzahlungKanal;
    if (!id) return summe;

    const kanal = await guild.channels.fetch(id);
    const msgs = await kanal.messages.fetch({ limit: 100 });

    for (const m of msgs.values()) {

        if (m.author.id !== guild.client.user.id) continue;

        const p = (m.embeds[0]?.footer?.text || "").split("|");
        if (p[0] !== "diamond-taxi-koop-pay" || !p[1]) continue;

        const t = blockStart(p[1], 0);
        if (t < vonMs || t >= bisMs) continue;

        for (const teil of (p[2] || "").split(",").filter(Boolean)) {
            const [uid, n] = teil.split(":");
            summe[uid] = (summe[uid] || 0) + Number(n);
        }
    }

    return summe;
}


module.exports = { schliesse, tick, handleKomponente, berechneCasino };
