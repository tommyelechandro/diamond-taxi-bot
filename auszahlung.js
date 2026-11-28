const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");
const fahrtenbuch = require("./fahrtenbuch.js");
const sanktionen = require("./sanktionen.js");
const stempelbonus = require("./stempelbonus.js");

// ======================================================
// WÖCHENTLICHE AUSZAHLUNG - jeden Sonntag um 15 Uhr (deutsche Zeit)
//
// Eine einzige Übersicht mit ALLEM, was ausgezahlt werden muss, pro Person zusammengerechnet:
//   1. Stunden-Sonderzahlung (Top 5 der Woche)
//   2. Fahrtenbuch-Bonus (alle offenen, noch nicht bezahlten Fahrten)
//   3. Nachtschicht-Zuschläge (01-07 Uhr) der Woche
// Dazu: Abgaben der Limousinen-Fahrten (was Fahrer UNS schulden) und überfällige Sanktionen.
//
// Zeitraum der Stunden: letzter Sonntag 15:00 bis heute 15:00.
// ======================================================

const MEDAILLEN = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
const ARTEN = { taxi: "🚕", tour: "🗺️", limousine: "🎩", bus: "🚌" };


function formatBetrag(zahl) {
    return zahl.toLocaleString("de-DE") + " $";
}

function zeit(minuten) {
    return `${Math.floor(minuten / 60)}h ${minuten % 60}m`;
}

function kanalOK(id) {
    return id && id !== "HIER_KANAL_ID_EINTRAGEN";
}

function datumString(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function datumKurz(ts) {
    return new Date(ts).toLocaleString("de-DE", {
        timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
    });
}

function chunk(bloecke, trenner, max) {

    const ergebnis = [];
    let aktuell = "";

    for (const b of bloecke) {
        if (aktuell.length + b.length + trenner.length > max && aktuell) {
            ergebnis.push(aktuell);
            aktuell = "";
        }
        aktuell += (aktuell ? trenner : "") + b;
    }

    if (aktuell) ergebnis.push(aktuell);

    return ergebnis;
}


// Zeitraum: [letzter Sonntag 15:00, dieser Sonntag 15:00)
function fenster(jetzt) {

    jetzt = jetzt || new Date();

    const ende = new Date(jetzt);
    ende.setHours(15, 0, 0, 0);

    while (ende.getDay() !== 0 || ende.getTime() > jetzt.getTime()) {
        ende.setDate(ende.getDate() - 1);
    }

    const start = new Date(ende);
    start.setDate(start.getDate() - 7);

    return { start, ende };
}


// Nachtschicht-Minuten (01:00-07:00) pro Name und Nacht
function berechneNacht(nachrichten, d, start, ende) {

    const offen = {};
    const schichten = [];

    for (const msg of nachrichten) {

        const info = d.parseStempelNachricht(msg.embeds[0]);
        if (!info) continue;

        if (info.typ === "ein") {
            offen[info.name] = msg.createdTimestamp;
            continue;
        }

        const ein = offen[info.name];
        delete offen[info.name];
        if (!ein) continue;

        schichten.push({ name: info.name, ein, aus: msg.createdTimestamp });
    }

    const proName = {};
    const t = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);

    while (t.getTime() <= ende.getTime()) {

        const n0 = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 1, 0, 0).getTime();
        const n1 = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 7, 0, 0).getTime();
        const tagKey = datumString(t);

        // nur Nächte, die komplett im Zeitraum liegen
        if (n0 >= start.getTime() && n1 <= ende.getTime()) {

            for (const s of schichten) {

                const ueberlappung = Math.min(s.aus, n1) - Math.max(s.ein, n0);

                if (ueberlappung > 0) {
                    if (!proName[s.name]) proName[s.name] = {};
                    proName[s.name][tagKey] = (proName[s.name][tagKey] || 0) + Math.round(ueberlappung / 60000);
                }
            }
        }

        t.setDate(t.getDate() + 1);
    }

    return proName;
}


// d = Helfer aus events.js: holeStempelNachrichten, parseStempelNachricht, findeMitgliedNachName
// Rückgabe: true = erledigt (gepostet oder schon vorhanden), false = Fehler / nicht konfiguriert
async function posteAuszahlung(guild, d) {

    try {

        const sonderId = config.fahrtenbuch.sonderzahlungKanal;

        if (!kanalOK(sonderId) || !kanalOK(config.stempeluhrKanal)) return false;

        const { start, ende } = fenster();
        const tagString = datumString(ende);

        const sonderKanal = await guild.channels.fetch(sonderId);
        const topKanal = kanalOK(config.stundenTop3Kanal) ? await guild.channels.fetch(config.stundenTop3Kanal) : null;

        const sonderMarker = `diamond-taxi-auszahlung-${tagString}`;
        const topMarker = `diamond-taxi-wochenstunden-${tagString}`;

        const gesehen = async (kanal, marker) => {
            const letzte = await kanal.messages.fetch({ limit: 20 });
            return letzte.some(m => m.author.id === guild.client.user.id && m.embeds[0]?.footer?.text === marker);
        };

        const sonderSchon = await gesehen(sonderKanal, sonderMarker);
        const topSchon = topKanal ? await gesehen(topKanal, topMarker) : true;

        if (sonderSchon && topSchon) return true;

        // ----- Stempeluhr einlesen -----
        const stempelKanal = await guild.channels.fetch(config.stempeluhrKanal);
        const nachrichten = (await d.holeStempelNachrichten(stempelKanal, new Date(start.getTime() - 24 * 60 * 60 * 1000)))
            .filter(m => m.createdTimestamp < ende.getTime());

        await guild.members.fetch();

        const personen = new Map();

        const person = name => {

            const mitglied = d.findeMitgliedNachName(guild, name);
            const key = mitglied ? mitglied.id : `name:${name}`;

            if (!personen.has(key)) {
                personen.set(key, {
                    key,
                    id: mitglied ? mitglied.id : null,
                    anzeige: mitglied ? `<@${mitglied.id}>` : `**${name}**`,
                    minuten: 0,
                    platz: null,
                    stundenBonus: 0,
                    fahrten: 0, fahrtenArten: { taxi: 0, tour: 0, limousine: 0, bus: 0 }, fahrtenBonus: 0,
                    nachtMinuten: 0, nachtBonus: 0
                });
            }

            return personen.get(key);
        };

        const personVonId = uid => {

            if (!personen.has(uid)) {
                personen.set(uid, {
                    key: uid, id: uid, anzeige: `<@${uid}>`, minuten: 0, platz: null, stundenBonus: 0,
                    fahrten: 0, fahrtenArten: { taxi: 0, tour: 0, limousine: 0, bus: 0 }, fahrtenBonus: 0,
                    nachtMinuten: 0, nachtBonus: 0
                });
            }

            return personen.get(uid);
        };

        // Arbeitsstunden im Zeitraum
        for (const msg of nachrichten) {

            if (msg.createdTimestamp < start.getTime()) continue;

            const info = d.parseStempelNachricht(msg.embeds[0]);
            if (!info || info.typ !== "aus" || info.arbeitszeitMinuten === null) continue;

            person(info.name).minuten += info.arbeitszeitMinuten;
        }

        // ----- 1. Stunden-Sonderzahlung (Top 5) -----
        const rangliste = [...personen.values()]
            .filter(p => p.minuten > 0)
            .sort((a, b) => b.minuten - a.minuten)
            .slice(0, 5);

        const bonusListe = stempelbonus.berechne(rangliste.map(p => [p.key, p.minuten]));

        rangliste.forEach((p, i) => {
            p.platz = i + 1;
            p.stundenBonus = bonusListe[i];
        });

        // ----- 3. Nachtschicht -----
        const nacht = berechneNacht(nachrichten, d, start, ende);
        const satz = config.auszahlung.nachtSatzPro30Min;

        for (const [name, tage] of Object.entries(nacht)) {

            const p = person(name);

            for (const minuten of Object.values(tage)) {
                p.nachtMinuten += minuten;
                p.nachtBonus += Math.floor(minuten / 30) * satz;
            }
        }

        // ----- 2. Fahrtenbuch -----
        await fahrtenbuch.lade(guild);

        const offeneFahrten = fahrtenbuch.alleFahrten().filter(t => t.status === "O");
        const abgaben = {};

        for (const t of offeneFahrten) {

            const p = personVonId(t.uid);

            p.fahrten++;
            p.fahrtenArten[t.art]++;
            p.fahrtenBonus += t.bonus;

            if (t.art === "limousine") {
                if (!abgaben[t.uid]) abgaben[t.uid] = { summe: 0, fahrten: [] };
                abgaben[t.uid].summe += t.abgabe;
                abgaben[t.uid].fahrten.push(t);
            }
        }

        // ----- 4. Diamond Casino (bestätigte halbe Stunden im Zeitraum) -----
        try {
            const casinoModul = require("./kooperation.js");
            const casino = await casinoModul.berechneCasino(guild, start.getTime(), ende.getTime());

            for (const [uid, n] of Object.entries(casino)) {
                const p = personVonId(uid);
                p.casinoBloecke = n;
                p.casinoBonus = n * config.kooperation.bonusProBlock;
            }
        } catch (error) {
            console.error("Casino-Berechnung fehlgeschlagen:", error.message);
        }

        // ----- Top 5 im Top-Stempeluhr-Kanal + DMs -----
        const gesamt = p => p.stundenBonus + p.fahrtenBonus + p.nachtBonus + (p.casinoBonus || 0);

        if (topKanal && !topSchon) {

            await topKanal.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("⏱️ Top 5 – Meiste Arbeitsstunden diese Woche")
                        .setColor(0x1abc9c)
                        .setDescription(
                            rangliste.length > 0
                                ? rangliste.map((p, i) =>
                                    `${MEDAILLEN[i]} ${p.anzeige} – ${zeit(p.minuten)} → Sonderzahlung **${formatBetrag(p.stundenBonus)}**`
                                ).join("\n")
                                : "Diese Woche wurden noch keine Schichten beendet."
                        )
                        .setFooter({ text: topMarker })
                        .setTimestamp()
                ]
            });

            for (const p of rangliste) {

                if (!p.id || p.stundenBonus <= 0) continue;

                try {

                    const user = await guild.client.users.fetch(p.id);

                    await user.send(
                        `🏆 **Sonderzahlung – Stempeluhr**\n` +
                        `Du warst diese Woche auf **Platz ${p.platz}** mit **${zeit(p.minuten)}** Arbeitszeit.\n` +
                        `Sonderzahlung für deine Stunden: **${formatBetrag(p.stundenBonus)}**\n\n` +
                        `Deine gesamte Auszahlung diese Woche (inkl. Fahrten und Nachtschicht): **${formatBetrag(gesamt(p))}**`
                    );

                } catch (error) {
                    console.error(`Sonderzahlungs-DM an ${p.key} fehlgeschlagen:`, error.message);
                }
            }
        }

        if (sonderSchon) return true;

        // ----- Gesamtübersicht im Sonderzahlung-Kanal -----
        const empfaenger = [...personen.values()].filter(p => gesamt(p) > 0).sort((a, b) => gesamt(b) - gesamt(a));

        const summeStunden = empfaenger.reduce((a, p) => a + p.stundenBonus, 0);
        const summeFahrten = empfaenger.reduce((a, p) => a + p.fahrtenBonus, 0);
        const summeNacht = empfaenger.reduce((a, p) => a + p.nachtBonus, 0);
        const summeCasino = empfaenger.reduce((a, p) => a + (p.casinoBonus || 0), 0);
        const summeGesamt = summeStunden + summeFahrten + summeNacht + summeCasino;

        const embeds = [];

        embeds.push(new EmbedBuilder()
            .setTitle("💸 Wochen-Auszahlung – Diamond Taxi")
            .setColor(0x1abc9c)
            .setDescription(
                `Zeitraum Stunden & Nachtschicht: <t:${Math.floor(start.getTime() / 1000)}:f> bis <t:${Math.floor(ende.getTime() / 1000)}:f>\n` +
                `Fahrtenbuch: alle bisher nicht bezahlten Fahrten\n\n` +
                (empfaenger.length > 0 ? `**${empfaenger.length}** Personen bekommen diese Woche Geld.` : "Diese Woche gibt es keine Auszahlungen.")
            )
            .addFields(
                { name: "⏱️ Stunden-Sonderzahlungen", value: formatBetrag(summeStunden), inline: true },
                { name: "🚖 Fahrtenbuch-Bonus", value: formatBetrag(summeFahrten), inline: true },
                { name: "🌙 Nachtschicht-Zuschläge", value: formatBetrag(summeNacht), inline: true },
                { name: "💎 Diamond Casino", value: formatBetrag(summeCasino), inline: true },
                { name: "💰 GESAMT auszuzahlen", value: `**${formatBetrag(summeGesamt)}**` }
            ));

        const bloecke = empfaenger.map(p => {

            const zeilen = [`${p.platz ? MEDAILLEN[p.platz - 1] + " " : ""}${p.anzeige}`];

            if (p.stundenBonus > 0) {
                zeilen.push(`⏱️ Stunden-Sonderzahlung: Platz ${p.platz}, ${zeit(p.minuten)} gearbeitet → **${formatBetrag(p.stundenBonus)}**`);
            }

            if (p.fahrtenBonus > 0) {
                const arten = Object.entries(ARTEN).filter(([k]) => p.fahrtenArten[k] > 0).map(([k, e]) => `${e} ${p.fahrtenArten[k]}`).join(" · ");
                zeilen.push(`🚖 Fahrtenbuch: ${p.fahrten} Fahrten (${arten}) → **${formatBetrag(p.fahrtenBonus)}**`);
            }

            if (p.nachtBonus > 0) {
                zeilen.push(`🌙 Nachtschicht: ${zeit(p.nachtMinuten)} → **${formatBetrag(p.nachtBonus)}**`);
            }

            if ((p.casinoBonus || 0) > 0) {
                zeilen.push(`💎 Diamond Casino: ${p.casinoBloecke} × 30 Min. → **${formatBetrag(p.casinoBonus)}**`);
            }

            zeilen.push(`💰 **Gesamt: ${formatBetrag(gesamt(p))}**`);

            return zeilen.join("\n");
        });

        chunk(bloecke, "\n\n", 3800).forEach((text, i) => {
            embeds.push(new EmbedBuilder()
                .setTitle(i === 0 ? "👥 Auszahlung pro Person" : "👥 Auszahlung pro Person (Fortsetzung)")
                .setColor(0x2ecc71)
                .setDescription(text));
        });

        // Abgaben (Limousine)
        const abgabeUser = Object.entries(abgaben).sort((a, b) => b[1].summe - a[1].summe);

        if (abgabeUser.length > 0) {

            const abgabeBloecke = abgabeUser.map(([uid, a]) =>
                `**<@${uid}> schuldet ${formatBetrag(a.summe)}**\n` +
                a.fahrten.map(t => `└ ${datumKurz(t.ts)} · ${t.von} → ${t.nach} · erhalten ${formatBetrag(t.preis)} → Abgabe ${formatBetrag(t.abgabe)}`).join("\n")
            );

            chunk(abgabeBloecke, "\n", 3800).forEach((text, i) => {
                embeds.push(new EmbedBuilder()
                    .setTitle(i === 0 ? "🎩 Abgaben an die Firma (Limousine)" : "🎩 Abgaben (Fortsetzung)")
                    .setColor(0x9b59b6)
                    .setDescription(text));
            });
        }

        // Überfällige Sanktionen
        try {

            const uebersicht = await sanktionen.holeUebersicht(guild);
            const jetztUnix = Math.floor(Date.now() / 1000);
            const ueberfaellig = uebersicht.offen.filter(s => s.fristUnix && s.fristUnix < jetztUnix);

            if (ueberfaellig.length > 0) {

                const zeilen = ueberfaellig.map(s => `<@${s.uid}> – **${s.betragText}** (fällig seit <t:${s.fristUnix}:R>)`);

                chunk(zeilen, "\n", 3800).forEach((text, i) => {
                    embeds.push(new EmbedBuilder()
                        .setTitle(i === 0 ? "⚖️ Überfällige Sanktionen" : "⚖️ Überfällige Sanktionen (Fortsetzung)")
                        .setColor(0xe74c3c)
                        .setDescription(text));
                });
            }

        } catch (error) {
            console.error("Überfällige Sanktionen für Auszahlung fehlgeschlagen:", error.message);
        }

        embeds.forEach(e => e.setFooter({ text: sonderMarker }));
        embeds[embeds.length - 1].setTimestamp();

        for (let i = 0; i < embeds.length; i += 5) {
            await sonderKanal.send({ embeds: embeds.slice(i, i + 5) });
        }

        // In die Personalakten eintragen (Arbeitszeit + Beträge dieser Woche)
        try {
            const akten = require("./akten.js");

            for (const p of personen.values()) {
                if (!p.id) continue;
                if (p.minuten <= 0 && gesamt(p) <= 0) continue;

                await akten.woche(guild, p.id, {
                    ende: ende.getTime(), minuten: p.minuten, platz: p.platz,
                    stunden: p.stundenBonus, nacht: p.nachtBonus,
                    fahrtenBonus: p.fahrtenBonus, fahrten: p.fahrten, casino: p.casinoBonus || 0
                });
            }
        } catch (error) {
            console.error("Akten-Einträge der Auszahlung fehlgeschlagen:", error.message);
        }

        return true;

    } catch (error) {
        console.error("Wochen-Auszahlung fehlgeschlagen:", error);
        return false;
    }
}


module.exports = { posteAuszahlung, fenster, _test: { fenster, berechneNacht } };
