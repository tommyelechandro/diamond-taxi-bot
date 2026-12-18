const {
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require("discord.js");
const config = require("./config.js");
const sanktionen = require("./sanktionen.js");
const fahrtenbuch = require("./fahrtenbuch.js");
const stempelbonus = require("./stempelbonus.js");
const tickets = require("./tickets.js");
const antibot = require("./antibot.js");
const berichte = require("./berichte.js");
const auszahlung = require("./auszahlung.js");
const syslog = require("./syslog.js");
const akten = require("./akten.js");
const kummerkasten = require("./kummerkasten.js");
const hausverbot = require("./hausverbot.js");
const ausbilder = require("./ausbilder.js");
const kooperation = require("./kooperation.js");
const auftragsbuch = require("./auftragsbuch.js");
const abmeldearchiv = require("./abmeldearchiv.js");
const werbung = require("./werbung.js");
const monatsbericht = require("./monatsbericht.js");
const flugschein = require("./flugschein.js");
const eventmodul = require("./event.js");

// Eindeutige Marker im Footer, damit wir alte Bot-Nachrichten wiederfinden
// und editieren, statt jedes Mal eine neue zu senden.
const TEAMLISTE_MARKER = "diamond-taxi-teamliste";
const BEWERBUNG_MARKER = "diamond-taxi-bewerbungsphase";
const GEBURTSTAGS_MARKER = "diamond-taxi-geburtstagsliste";
const ABMELDUNG_MARKER = "diamond-taxi-abmeldeliste";


function formatBetrag(zahl) {
    return zahl.toLocaleString("de-DE") + " $";
}


// Datum im Format TT.MM.JJJJ -> Date-Objekt
function parseDatumMitJahr(input, defaultStunde, defaultMinute) {

    const match = /^([0-9]{1,2})\.([0-9]{1,2})\.([0-9]{4})$/.exec(input.trim());
    if (!match) return null;

    const tag = parseInt(match[1], 10);
    const monat = parseInt(match[2], 10);
    const jahr = parseInt(match[3], 10);

    if (monat < 1 || monat > 12) return null;

    const tageProMonat = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (tag < 1 || tag > tageProMonat[monat - 1]) return null;

    return new Date(jahr, monat - 1, tag, defaultStunde, defaultMinute, 0);
}


// ======================
// TEAMLISTE (automatisch, CEO oben - Praktikant unten)
// ======================
async function aktualisiereTeamliste(guild) {

    if (!config.teamUpdateKanal || config.teamUpdateKanal === "HIER_KANAL_ID_EINTRAGEN") {
        return;
    }

    let kanal;

    try {
        kanal = await guild.channels.fetch(config.teamUpdateKanal);
    } catch (error) {
        console.error("Team-Update-Kanal konnte nicht geladen werden:", error.message);
        return;
    }

    if (!kanal) return;

    await guild.members.fetch();

    flugschein.aktualisiere(guild).catch(() => {});
    tickets.aktualisiereKapazitaet(guild).catch(() => {});

    const felder = [];

    // Object.entries behält die Reihenfolge aus config.js -> dort steht CEO zuerst
    for (const [rang, rollenID] of Object.entries(config.rollen)) {

        const rolle = guild.roles.cache.get(rollenID);
        if (!rolle) continue;

        const mitglieder = rolle.members.map(m => `<@${m.id}>`);

        if (mitglieder.length > 0) {
            felder.push({
                name: `${rang} (${mitglieder.length})`,
                value: mitglieder.join("\n").slice(0, 1024)
            });
        }
    }

    const embed = new EmbedBuilder()
        .setTitle("🚕💎 Diamond Taxi – Teamliste")
        .setColor(0x1abc9c)
        .setDescription(
            felder.length > 0
                ? "Aktuelle Mitarbeiter, sortiert nach Rang (höchster zuerst):"
                : "Aktuell sind keine Mitarbeiter eingetragen."
        )
        .addFields(felder.slice(0, 25))
        .setFooter({ text: TEAMLISTE_MARKER })
        .setTimestamp();

    try {

        const nachrichten = await kanal.messages.fetch({ limit: 50 });

        const alteTeamliste = nachrichten.find(msg =>
            msg.author.id === guild.client.user.id &&
            msg.embeds[0]?.footer?.text === TEAMLISTE_MARKER
        );

        if (alteTeamliste) {
            await alteTeamliste.edit({ embeds: [embed] });
        } else {
            await kanal.send({ embeds: [embed] });
        }

    } catch (error) {
        console.error("Teamliste konnte nicht gesendet/aktualisiert werden:", error.message);
    }
}


// ======================
// BEWERBUNGSPHASE (live Status + Countdown + Bild + LIVE-Button)
// ======================
async function holeBewerbungsBild(guild, nachrichtID) {

    try {

        if (!config.bewerbungsphaseBilderKanal || !nachrichtID) return null;

        const bilderKanal = await guild.channels.fetch(config.bewerbungsphaseBilderKanal);
        const nachricht = await bilderKanal.messages.fetch(nachrichtID);

        return nachricht.attachments.first()?.url || null;

    } catch (error) {
        console.error("Bewerbungsphase-Bild konnte nicht geladen werden:", error.message);
        return null;
    }
}


async function aktualisiereBewerbungsStatus(guild, status, terminInput) {

    const kanalID =
        (config.bewerbungsKanal && config.bewerbungsKanal !== "HIER_KANAL_ID_EINTRAGEN")
            ? config.bewerbungsKanal
            : config.teamUpdateKanal;

    if (!kanalID || kanalID === "HIER_KANAL_ID_EINTRAGEN") {
        return null;
    }

    let kanal;

    try {
        kanal = await guild.channels.fetch(kanalID);
    } catch (error) {
        console.error("Bewerbungs-Kanal konnte nicht geladen werden:", error.message);
        return null;
    }

    if (!kanal) return null;

    const istOffen = status === "offen";

    const bildFallbackOffen = "https://placehold.co/700x150/2ecc71/ffffff.png?text=Bewerbungsphase+OFFEN";
    const bildFallbackGeschlossen = "https://placehold.co/700x150/e74c3c/ffffff.png?text=Bewerbungsphase+GESCHLOSSEN";

    const bildUrl = await holeBewerbungsBild(
        guild,
        istOffen ? config.bewerbungsphaseNachrichtOffenID : config.bewerbungsphaseNachrichtGeschlossenID
    ) || (istOffen ? bildFallbackOffen : bildFallbackGeschlossen);

    const embed = new EmbedBuilder()
        .setTitle(istOffen ? "🟢 Bewerbungsphase: OFFEN" : "🔴 Bewerbungsphase: GESCHLOSSEN")
        .setColor(istOffen ? 0x2ecc71 : 0xe74c3c)
        .setDescription(
            istOffen
                ? "Wir suchen aktuell aktiv nach neuen Mitarbeitern! Öffnet ein Ticket, um euch zu bewerben."
                : "Aktuell nehmen wir keine neuen Bewerbungen an. Schaut später wieder vorbei!"
        )
        .setImage(bildUrl)
        .setFooter({ text: BEWERBUNG_MARKER })
        .setTimestamp();

    if (terminInput) {

        const datum = parseDatumMitJahr(terminInput, istOffen ? 18 : 9, 0);

        if (datum) {
            const unix = Math.floor(datum.getTime() / 1000);
            embed.addFields({
                name: istOffen ? "Schließt voraussichtlich am" : "Wieder offen ab",
                value: `<t:${unix}:F>  (<t:${unix}:R>)`
            });
        }
    }

    const liveButton = new ButtonBuilder()
        .setCustomId("bewerbungsphase_status_anzeige")
        .setLabel(istOffen ? "🔴 LIVE" : "⚪ Geschlossen")
        .setStyle(istOffen ? ButtonStyle.Danger : ButtonStyle.Secondary)
        .setDisabled(true);

    const row = new ActionRowBuilder().addComponents(liveButton);

    try {

        const nachrichten = await kanal.messages.fetch({ limit: 50 });

        const alterStatus = nachrichten.find(msg =>
            msg.author.id === guild.client.user.id &&
            msg.embeds[0]?.footer?.text === BEWERBUNG_MARKER
        );

        if (alterStatus) {
            await alterStatus.edit({ embeds: [embed], components: [row] });
        } else {
            await kanal.send({ embeds: [embed], components: [row] });
        }

    } catch (error) {
        console.error("Bewerbungsstatus konnte nicht aktualisiert werden:", error.message);
    }

    return kanal;
}


// ======================
// GEBURTSTAGSLISTE
// ======================

function parseDatum(input) {

    const match = /^([0-9]{1,2})\.([0-9]{1,2})$/.exec(input.trim());
    if (!match) return null;

    const tag = parseInt(match[1], 10);
    const monat = parseInt(match[2], 10);

    if (monat < 1 || monat > 12) return null;

    const tageProMonat = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (tag < 1 || tag > tageProMonat[monat - 1]) return null;

    return { tag, monat };
}


function parseListenFeld(feldValue) {

    if (!feldValue) return [];

    return feldValue.split("\n").map(zeile => {

        const match = /^<@!?([0-9]+)>\s*-\s*([0-9]{1,2})\.([0-9]{1,2})$/.exec(zeile.trim());
        if (!match) return null;

        return {
            id: match[1],
            tag: parseInt(match[2], 10),
            monat: parseInt(match[3], 10)
        };

    }).filter(Boolean);
}


function baueListenFeld(eintraege) {

    const sortiert = [...eintraege].sort((a, b) =>
        a.monat - b.monat || a.tag - b.tag
    );

    return sortiert
        .map(e => `<@${e.id}> - ${String(e.tag).padStart(2, "0")}.${String(e.monat).padStart(2, "0")}`)
        .join("\n")
        .slice(0, 1024);
}


async function findeGeburtstagsListe(guild) {

    if (!config.geburtstagsKanal || config.geburtstagsKanal === "HIER_KANAL_ID_EINTRAGEN") {
        return null;
    }

    const kanal = await guild.channels.fetch(config.geburtstagsKanal);
    if (!kanal) return null;

    const nachrichten = await kanal.messages.fetch({ limit: 50 });

    const liste = nachrichten.find(msg =>
        msg.author.id === guild.client.user.id &&
        msg.embeds[0]?.footer?.text === GEBURTSTAGS_MARKER
    );

    return { kanal, liste };
}


async function setzeGeburtstag(guild, userId, tag, monat) {

    if (!config.geburtstagsKanal || config.geburtstagsKanal === "HIER_KANAL_ID_EINTRAGEN") {
        throw new Error("Geburtstags-Kanal ist noch nicht in config.js eingetragen.");
    }

    const daten = await findeGeburtstagsListe(guild);

    let eintraege = daten.liste
        ? parseListenFeld(daten.liste.embeds[0].fields[0]?.value)
        : [];

    eintraege = eintraege.filter(e => e.id !== userId);
    eintraege.push({ id: userId, tag, monat });

    const embed = new EmbedBuilder()
        .setTitle("🎂 Diamond Taxi – Geburtstagsliste")
        .setColor(0xf1c40f)
        .setDescription("Trag deinen Geburtstag mit `/geburtstag` ein – du kannst auch den Geburtstag von Kollegen eintragen (Option „person“). Der Bot gratuliert automatisch am richtigen Tag!")
        .addFields({
            name: "Geburtstage",
            value: baueListenFeld(eintraege) || "Noch keine Einträge."
        })
        .setFooter({ text: GEBURTSTAGS_MARKER })
        .setTimestamp();

    if (daten.liste) {
        await daten.liste.edit({ embeds: [embed] });
    } else {
        await daten.kanal.send({ embeds: [embed] });
    }
}


async function pruefeGeburtstage(guild) {

    try {

        const daten = await findeGeburtstagsListe(guild);
        if (!daten) return;

        // Liste automatisch anlegen, falls sie im Kanal noch nicht existiert
        if (!daten.liste) {
            daten.liste = await daten.kanal.send({
                embeds: [new EmbedBuilder()
                    .setTitle("🎂 Diamond Taxi – Geburtstagsliste")
                    .setColor(0xf1c40f)
                    .setDescription("Trag deinen Geburtstag mit `/geburtstag` ein – du kannst auch den Geburtstag von Kollegen eintragen (Option „person“). Der Bot gratuliert automatisch am richtigen Tag!")
                    .addFields({ name: "Geburtstage", value: "Noch keine Einträge." })
                    .setFooter({ text: GEBURTSTAGS_MARKER })
                    .setTimestamp()]
            });
        }

        const eintraege = parseListenFeld(daten.liste.embeds[0].fields[0]?.value);

        const heute = new Date();
        const tag = heute.getDate();
        const monat = heute.getMonth() + 1;
        const heuteString = heute.toISOString().slice(0, 10);

        const geburtstagsKinder = eintraege.filter(e => e.tag === tag && e.monat === monat);
        if (geburtstagsKinder.length === 0) return;

        const kanal = daten.kanal;
        const letzteNachrichten = await kanal.messages.fetch({ limit: 30 });

        for (const person of geburtstagsKinder) {

            const markerText = `diamond-taxi-geburtstag-${heuteString}-${person.id}`;

            const schonGratuliert = letzteNachrichten.some(msg =>
                msg.author.id === guild.client.user.id &&
                msg.embeds[0]?.footer?.text === markerText
            );

            if (schonGratuliert) continue;

            const embed = new EmbedBuilder()
                .setTitle("🎉🎂 Alles Gute zum Geburtstag!")
                .setDescription(
                    `Herzlichen Glückwunsch <@${person.id}>! Das ganze Team von Diamond Taxi wünscht dir alles Gute! 🥳`
                )
                .setColor(0xf1c40f)
                .setFooter({ text: markerText })
                .setTimestamp();

            await kanal.send({ embeds: [embed] });
        }

    } catch (error) {
        console.error("Geburtstags-Check fehlgeschlagen:", error.message);
    }
}


// ======================
// ABMELDELISTE (live, mit Rückkehr-Countdown)
// ======================

function parseAbmeldeZeile(zeile) {

    const match = /^<@!?([0-9]+)>\s*-\s*<t:([0-9]+):d>\s*bis\s*<t:([0-9]+):d>\s*\(wieder da <t:[0-9]+:R>\)\s*-\s*Grund:\s*(.+)$/.exec(zeile.trim());
    if (!match) return null;

    return {
        id: match[1],
        vonUnix: parseInt(match[2], 10),
        bisUnix: parseInt(match[3], 10),
        grund: match[4]
    };
}


function baueAbmeldeZeile(e) {
    return `<@${e.id}> - <t:${e.vonUnix}:d> bis <t:${e.bisUnix}:d> (wieder da <t:${e.bisUnix}:R>) - Grund: ${e.grund}`;
}


async function aktualisiereAbmeldeliste(guild, neuerEintrag) {

    if (!config.abmeldungKanal || config.abmeldungKanal === "HIER_KANAL_ID_EINTRAGEN") {
        return null;
    }

    const kanal = await guild.channels.fetch(config.abmeldungKanal);
    const nachrichten = await kanal.messages.fetch({ limit: 50 });

    const alteListe = nachrichten.find(msg =>
        msg.author.id === guild.client.user.id &&
        msg.embeds[0]?.footer?.text === ABMELDUNG_MARKER
    );

    let eintraege = alteListe
        ? (alteListe.embeds[0].fields[0]?.value || "").split("\n").map(parseAbmeldeZeile).filter(Boolean)
        : [];

    const jetzt = Math.floor(Date.now() / 1000);

    // abgelaufene Abmeldungen automatisch entfernen
    eintraege = eintraege.filter(e => e.bisUnix > jetzt);

    if (neuerEintrag) {
        eintraege = eintraege.filter(e => e.id !== neuerEintrag.id);
        eintraege.push(neuerEintrag);
    }

    eintraege.sort((a, b) => a.bisUnix - b.bisUnix);

    const embed = new EmbedBuilder()
        .setTitle("📋 Aktuelle Abmeldungen")
        .setColor(0x95a5a6)
        .setDescription("Automatisch aktualisiert – abgelaufene Einträge verschwinden von selbst.")
        .addFields({
            name: "Abmeldungen",
            value: eintraege.length > 0
                ? eintraege.map(baueAbmeldeZeile).join("\n").slice(0, 1024)
                : "Aktuell ist niemand abgemeldet."
        })
        .setFooter({ text: ABMELDUNG_MARKER })
        .setTimestamp();

    if (alteListe) {
        await alteListe.edit({ embeds: [embed] });
    } else {
        await kanal.send({ embeds: [embed] });
    }

    return kanal;
}


async function bereinigeAbmeldungen(guild) {
    try {
        await aktualisiereAbmeldeliste(guild, null);
    } catch (error) {
        console.error("Abmeldeliste-Bereinigung fehlgeschlagen:", error.message);
    }
}


// ======================
// TAGES-ZITAT
// ======================
const FALLBACK_ZITATE = [
    "Der frühe Vogel fängt den Wurm.",
    "Wer kämpft, kann verlieren. Wer nicht kämpft, hat schon verloren.",
    "Steter Tropfen höhlt den Stein.",
    "Aller Anfang ist schwer.",
    "Übung macht den Meister.",
    "Ohne Fleiß kein Preis.",
    "Kleine Schritte führen auch zum Ziel.",
    "Was dich nicht umbringt, macht dich stärker.",
    "Der Weg ist das Ziel.",
    "Wer nicht wagt, der nicht gewinnt."
];


async function posteTagesZitat(guild) {

    try {

        if (!config.zitatKanal || config.zitatKanal === "HIER_KANAL_ID_EINTRAGEN") return;

        const kanal = await guild.channels.fetch(config.zitatKanal);

        const heuteString = new Date().toISOString().slice(0, 10);
        const markerText = `diamond-taxi-zitat-${heuteString}`;

        const letzteNachrichten = await kanal.messages.fetch({ limit: 5 });

        const schonGepostet = letzteNachrichten.some(msg =>
            msg.author.id === guild.client.user.id &&
            msg.embeds[0]?.footer?.text === markerText
        );

        if (schonGepostet) return;

        let zitatText = null;
        let autor = null;

        try {
            const response = await fetch("https://zenquotes.io/api/today");
            const daten = await response.json();
            if (Array.isArray(daten) && daten[0]?.q) {
                zitatText = daten[0].q;
                autor = daten[0].a;
            }
        } catch (error) {
            console.error("Zitat-API nicht erreichbar, nutze Fallback:", error.message);
        }

        if (!zitatText) {
            zitatText = FALLBACK_ZITATE[Math.floor(Math.random() * FALLBACK_ZITATE.length)];
        }

        const embed = new EmbedBuilder()
            .setTitle("💬 Zitat des Tages")
            .setDescription(`*${zitatText}*` + (autor ? `\n— ${autor}` : ""))
            .setColor(0x2c3e50)
            .setFooter({ text: markerText })
            .setTimestamp();

        await kanal.send({ embeds: [embed] });

    } catch (error) {
        console.error("Tages-Zitat fehlgeschlagen:", error.message);
    }
}


// ======================
// STEMPELUHR-AUSWERTUNG
// ======================
const NACHT_START_STUNDE = 1;
const NACHT_END_STUNDE = 7;
const NACHT_SATZ_PRO_30MIN = 25000;


function combinedEmbedText(embed) {
    const teile = [embed.description || ""];
    if (embed.fields) {
        for (const f of embed.fields) {
            teile.push(`${f.name}: ${f.value}`);
        }
    }
    return teile.join("\n");
}


function parseStempelNachricht(embed) {

    if (!embed || !embed.title) return null;

    const istEin = embed.title.includes("Eingestempelt");
    const istAus = embed.title.includes("Ausgestempelt");
    if (!istEin && !istAus) return null;

    const text = combinedEmbedText(embed);

    const nameMatch = /\*\*(.+?)\*\*\s*hat sich/.exec(text);
    if (!nameMatch) return null;

    let arbeitszeitMinuten = null;
    const azMatch = /Arbeitszeit:\*{0,2}\s*(\d+)h\s*(\d+)m/.exec(text);

    if (azMatch) {
        arbeitszeitMinuten = parseInt(azMatch[1], 10) * 60 + parseInt(azMatch[2], 10);
    }

    return { typ: istEin ? "ein" : "aus", name: nameMatch[1].trim(), arbeitszeitMinuten };
}


// Holt alle Nachrichten aus einem Kanal seit einem Zeitpunkt (mit Pagination, max. 100 pro Abruf)
async function holeStempelNachrichten(kanal, seitWann) {

    let alle = [];
    let vorId;

    while (true) {

        const optionen = { limit: 100 };
        if (vorId) optionen.before = vorId;

        const batch = await kanal.messages.fetch(optionen);
        if (batch.size === 0) break;

        const batchArray = Array.from(batch.values());
        alle = alle.concat(batchArray);

        const letzte = batchArray[batchArray.length - 1];
        vorId = letzte.id;

        if (letzte.createdTimestamp < seitWann.getTime()) break;
        if (batch.size < 100) break;
    }

    return alle
        .filter(m => m.createdTimestamp >= seitWann.getTime())
        .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}


function findeMitgliedNachName(guild, name) {

    const gesucht = name.trim().toLowerCase();

    return guild.members.cache.find(m =>
        m.displayName.toLowerCase() === gesucht ||
        m.user.username.toLowerCase() === gesucht ||
        (m.user.globalName || "").toLowerCase() === gesucht
    ) || null;
}


function montagDieserWoche() {
    const jetzt = new Date();
    const tag = jetzt.getDay(); // 0 = Sonntag
    const diff = (tag === 0 ? -6 : 1 - tag);
    return new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + diff, 0, 0, 0);
}


async function posteNachtstunden(guild) {

    try {

        if (!config.stempeluhrKanal || !config.nachtschichtKanal) return;
        if (config.stempeluhrKanal === "HIER_KANAL_ID_EINTRAGEN" || config.nachtschichtKanal === "HIER_KANAL_ID_EINTRAGEN") return;

        const quellKanal = await guild.channels.fetch(config.stempeluhrKanal);
        const zielKanal = await guild.channels.fetch(config.nachtschichtKanal);

        const jetzt = new Date();
        const heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate());
        const nachtStart = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate(), NACHT_START_STUNDE, 0, 0);
        const nachtEnde = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate(), NACHT_END_STUNDE, 0, 0);

        const heuteString = jetzt.toISOString().slice(0, 10);
        const markerText = `diamond-taxi-nachtstunden-${heuteString}`;

        const letzteNachrichten = await zielKanal.messages.fetch({ limit: 10 });
        const schonGepostet = letzteNachrichten.some(msg =>
            msg.author.id === guild.client.user.id &&
            msg.embeds[0]?.footer?.text === markerText
        );
        if (schonGepostet) return;

        const gestern = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - 1);
        const nachrichten = await holeStempelNachrichten(quellKanal, gestern);

        const offeneEinstempelung = {};
        const nachtMinutenProName = {};

        for (const msg of nachrichten) {

            const embed = msg.embeds[0];
            const info = parseStempelNachricht(embed);
            if (!info) continue;

            if (info.typ === "ein") {
                offeneEinstempelung[info.name] = msg.createdTimestamp;
                continue;
            }

            const einZeit = offeneEinstempelung[info.name];
            delete offeneEinstempelung[info.name];
            if (!einZeit) continue;

            const ausZeit = msg.createdTimestamp;
            const overlapStart = Math.max(einZeit, nachtStart.getTime());
            const overlapEnde = Math.min(ausZeit, nachtEnde.getTime());

            if (overlapEnde > overlapStart) {
                const minuten = Math.round((overlapEnde - overlapStart) / 60000);
                nachtMinutenProName[info.name] = (nachtMinutenProName[info.name] || 0) + minuten;
            }
        }

        const eintraege = Object.entries(nachtMinutenProName).filter(([, min]) => min > 0);

        const embed = new EmbedBuilder()
            .setTitle("🌙 Nachtschicht-Auswertung (01:00 - 07:00 Uhr)")
            .setColor(0x34495e)
            .setDescription(
                eintraege.length > 0
                    ? eintraege.map(([name, minuten]) => {
                        const bloecke = Math.floor(minuten / 30);
                        const betrag = bloecke * NACHT_SATZ_PRO_30MIN;
                        return `**${name}** – ${Math.floor(minuten / 60)}h ${minuten % 60}m → ${betrag.toLocaleString("de-DE")} $`;
                    }).join("\n")
                    : "Letzte Nacht wurde niemand in der Nachtschicht (01-07 Uhr) erfasst."
            )
            .setFooter({ text: markerText })
            .setTimestamp();

        const nachricht = await zielKanal.send({ embeds: [embed] });
        await nachricht.react("✅");

        await guild.members.fetch();

        for (const [name, minuten] of eintraege) {

            const mitglied = findeMitgliedNachName(guild, name);
            if (!mitglied) continue;

            const bloecke = Math.floor(minuten / 30);
            const betrag = bloecke * NACHT_SATZ_PRO_30MIN;

            try {
                await mitglied.send(
                    `🌙 Du hast letzte Nacht (01-07 Uhr) **${Math.floor(minuten / 60)}h ${minuten % 60}m** in der Nachtschicht gearbeitet.\n` +
                    `Dafür stehen dir **${betrag.toLocaleString("de-DE")} $** zu (${NACHT_SATZ_PRO_30MIN.toLocaleString("de-DE")} $ pro angefangene 30 Min).`
                );
            } catch (error) {
                console.error(`Nachtschicht-DM an ${name} fehlgeschlagen:`, error.message);
            }
        }

    } catch (error) {
        console.error("Nachtschicht-Auswertung fehlgeschlagen:", error.message);
    }
}


// ======================
// BEWERBUNGSGESPRÄCHE
// ======================

function parseDatumUndUhrzeit(datumInput, uhrzeitInput) {

    const datumMatch = /^([0-9]{1,2})\.([0-9]{1,2})\.([0-9]{4})$/.exec(datumInput.trim());
    if (!datumMatch) return null;

    const uhrzeitMatch = /^([0-9]{1,2}):([0-9]{2})$/.exec(uhrzeitInput.trim());
    if (!uhrzeitMatch) return null;

    const tag = parseInt(datumMatch[1], 10);
    const monat = parseInt(datumMatch[2], 10);
    const jahr = parseInt(datumMatch[3], 10);
    const stunde = parseInt(uhrzeitMatch[1], 10);
    const minute = parseInt(uhrzeitMatch[2], 10);

    if (monat < 1 || monat > 12) return null;

    const tageProMonat = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (tag < 1 || tag > tageProMonat[monat - 1]) return null;
    if (stunde < 0 || stunde > 23 || minute < 0 || minute > 59) return null;

    return new Date(jahr, monat - 1, tag, stunde, minute, 0);
}


async function pruefeGespraechsErinnerungen(guild) {

    try {

        if (!config.bewerbungsgespraecheKanal || config.bewerbungsgespraecheKanal === "HIER_KANAL_ID_EINTRAGEN") {
            return;
        }

        const kanal = await guild.channels.fetch(config.bewerbungsgespraecheKanal);
        const nachrichten = await kanal.messages.fetch({ limit: 50 });

        const jetzt = Date.now();

        for (const msg of nachrichten.values()) {

            if (msg.author.id !== guild.client.user.id) continue;

            const embed = msg.embeds[0];
            if (!embed?.footer?.text?.startsWith("diamond-taxi-gespraech|")) continue;

            const erinnerungFeld = embed.fields.find(f => f.name === "Erinnerung");
            if (!erinnerungFeld || erinnerungFeld.value.includes("✅")) continue;

            const teile = embed.footer.text.split("|");
            const terminUnix = parseInt(teile[1], 10);
            if (!terminUnix) continue;

            const minutenBis = (terminUnix * 1000 - jetzt) / 60000;

            // Erinnerungsfenster: 10-17 Minuten vor dem Termin (Check läuft alle 5 Minuten)
            if (minutenBis > 17 || minutenBis < 10) continue;

            const bewerberFeld = embed.fields.find(f => f.name === "Bewerber");
            const mitarbeiterFeld = embed.fields.find(f => f.name === "Mitarbeiter");
            const ortFeld = embed.fields.find(f => f.name === "Ort");

            const bewerberId = bewerberFeld?.value.match(/[0-9]+/)?.[0];
            const mitarbeiterId = mitarbeiterFeld?.value.match(/[0-9]+/)?.[0];

            for (const id of [bewerberId, mitarbeiterId]) {

                if (!id) continue;

                try {
                    const user = await guild.client.users.fetch(id);
                    await user.send(
                        `⏰ Erinnerung: In ca. 15 Minuten ist dein Bewerbungsgespräch (<t:${terminUnix}:t>) bei **${ortFeld?.value || "Diamond Taxi"}**.`
                    );
                } catch (error) {
                    console.error("Erinnerungs-DM fehlgeschlagen:", error.message);
                }
            }

            const neueFelder = embed.fields.map(f =>
                f.name === "Erinnerung"
                    ? { name: "Erinnerung", value: "✅ Gesendet" }
                    : { name: f.name, value: f.value, inline: f.inline }
            );

            const neuesEmbed = EmbedBuilder.from(embed).setFields(neueFelder);
            await msg.edit({ embeds: [neuesEmbed] });
        }

    } catch (error) {
        console.error("Gespräch-Erinnerung fehlgeschlagen:", error.message);
    }
}


// ======================
// HAUPT-HANDLER
// ======================
async function leitungsGespraech(interaction) {

    const leitung = [config.leitungRolle, ...config.leitungsebene].some(id => interaction.member.roles.cache.has(id));

    if (!leitung) {
        return interaction.reply({ content: "❌ Das darf nur die Leitungsebene.", ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const datum = interaction.options.getString("datum");
    const uhrzeit = interaction.options.getString("uhrzeit");
    const thema = interaction.options.getString("thema");
    const ort = interaction.options.getString("ort") || "Zentrale";

    const kanal = await interaction.guild.channels.fetch(config.leitungsgespraechKanal);

    const nachricht = await kanal.send({
        content: `<@&${config.leitungRolle}>`,
        embeds: [new EmbedBuilder()
            .setTitle("🗓️ Leitungsgespräch")
            .setColor(0x9b59b6)
            .addFields(
                { name: "Datum", value: datum, inline: true },
                { name: "Uhrzeit", value: `${uhrzeit} Uhr`, inline: true },
                { name: "Ort", value: ort, inline: true },
                ...(thema ? [{ name: "Thema", value: thema }] : []),
                { name: "Angesetzt von", value: `<@${interaction.user.id}>`, inline: true }
            )
            .setDescription("Bitte reagiert mit ✅ oder ❌, ob ihr teilnehmen könnt.")
            .setTimestamp()]
    });

    await nachricht.react("✅").catch(() => {});
    await nachricht.react("❌").catch(() => {});

    return interaction.editReply({ content: `✅ Leitungsgespräch wurde in <#${kanal.id}> gepostet.` });
}


// Mitarbeiter hat den Server verlassen
async function mitarbeiterVerlassen(member) {

    const guild = member.guild;
    if (guild.id !== config.serverId || member.user?.bot) return;

    const uid = member.id;

    // Offene Tickets der Person löschen (Verlauf bleibt im Ticket-Log)
    try {
        await tickets.loescheTicketsVon(guild, uid);
    } catch (error) {
        console.error("Tickets beim Austritt löschen fehlgeschlagen:", error.message);
    }

    const akteKanal = akten.findeAkte(guild, uid);
    const warMitarbeiter =
        member.roles?.cache?.has(config.mitarbeiterRolle) ||
        Object.values(config.rollen).some(id => member.roles?.cache?.has(id)) ||
        (akteKanal && akteKanal.parentId === config.akten.kategorie);

    if (!warMitarbeiter) return;

    const rang = Object.keys(config.rollen).find(n => member.roles?.cache?.has(config.rollen[n])) || "unbekannt";
    const name = member.displayName || member.user?.username || uid;

    const bezahlt = await sanktionen.markiereAlleBezahlt(guild, uid);

    await akten.schliesse(guild, uid, "Hat den Server verlassen (automatische Kündigung)");

    const embed = new EmbedBuilder()
        .setTitle("🚪 Mitarbeiter hat den Server verlassen")
        .setColor(0xc0392b)
        .setDescription(
            `**${name}** (<@${uid}>, Rang: **${rang}**) hat den Discord verlassen und wurde **automatisch gekündigt**.\n` +
            `Die Personalakte wurde in „Geschlossene Akten“ verschoben.` +
            (bezahlt > 0 ? `\n${bezahlt} offene Sanktion(en) wurden automatisch als bezahlt markiert.` : "")
        )
        .setTimestamp();

    if (akteKanal) {
        await akteKanal.send({ content: `<@&${config.leitungRolle}>`, embeds: [embed] }).catch(() => {});
    }

    await require("./teamupdate.js").kuendigung(guild, uid, name, rang, "Hat den Server verlassen (automatische Kündigung)");

    try {
        const leitungKanal = await guild.channels.fetch(config.berichte.kanal);
        await leitungKanal.send({ content: `<@&${config.leitungRolle}>`, embeds: [embed] });
    } catch (error) {
        syslog.log(guild, "Austritt: Leitung nicht informiert", error.message);
    }

    try {
        await aktualisiereTeamliste(guild);
    } catch (error) {
        console.error("Teamliste-Update fehlgeschlagen:", error.message);
    }
}


const handleInteraction = async (interaction) => {

    if (!interaction.isChatInputCommand() && !interaction.isStringSelectMenu() && !interaction.isUserSelectMenu() && !interaction.isButton() && !interaction.isModalSubmit()) return;

    try {

        // ======================
        // SANKTIONS-OBERFLÄCHE (Auswahl, Buttons, Modals)
        // ======================
        if (!interaction.isChatInputCommand()) {

            if (interaction.customId.startsWith("sanktion_")) {
                await sanktionen.handleKomponente(interaction, aktualisiereTeamliste);
            } else if (interaction.customId.startsWith("fb_")) {
                await fahrtenbuch.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("ev_")) {
                await eventmodul.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("wb_")) {
                await werbung.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("tk_")) {
                await tickets.handleKomponente(interaction, aktualisiereTeamliste);
            } else if (interaction.customId.startsWith("kk_")) {
                await kummerkasten.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("ab_done")) {
                await auftragsbuch.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("ko_")) {
                await kooperation.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("au_bef")) {
                await ausbilder.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("ak_es")) {
                await akten.handleEintragAuswahl(interaction);
            } else if (interaction.customId.startsWith("ak_em")) {
                await akten.handleEintragModal(interaction);
            } else if (interaction.customId.startsWith("ak_voll")) {
                await akten.handleKomponente(interaction);
            } else if (interaction.customId.startsWith("ak_zurueck")) {
                await akten.handleZurueck(interaction);
            }

            return;
        }


        // ======================
        // TEAMLISTE (manuell)
        // ======================
        if (interaction.commandName === "teamliste") {

            await interaction.deferReply({ ephemeral: true });
            await aktualisiereTeamliste(interaction.guild);

            return interaction.editReply({ content: "✅ Teamliste wurde aktualisiert." });
        }


        // ======================
        // BEWERBUNGSPHASE
        // ======================
        if (interaction.commandName === "bewerbungsphase") {

            const status = interaction.options.getString("status");
            const eigeneNachricht = interaction.options.getString("nachricht");
            const wiederoeffnung = interaction.options.getString("wiederoeffnung");
            const naechsteSchliessung = interaction.options.getString("naechste_schliessung");

            await interaction.deferReply({ ephemeral: true });

            const terminInput = status === "offen" ? naechsteSchliessung : wiederoeffnung;

            const kanal = await aktualisiereBewerbungsStatus(interaction.guild, status, terminInput);

            if (!kanal) {
                return interaction.editReply({
                    content: "❌ Kein Kanal konfiguriert. Trag in config.js bei `bewerbungsKanal` oder `teamUpdateKanal` eine Kanal-ID ein."
                });
            }

            if (status === "offen") {

                const text = eigeneNachricht ||
                    "Ab sofort ist unsere Bewerbungsphase wieder offen! Öffnet ein Ticket und schreibt uns, wann ihr Zeit für ein Bewerbungsgespräch habt – wir kümmern uns darum.";

                await kanal.send({
                    content: `<@&${config.bürgerRolle}>\n\n${text}`
                });
            }

            return interaction.editReply({
                content: status === "offen"
                    ? "✅ Bewerbungsphase wurde geöffnet, alle Bürger wurden benachrichtigt."
                    : "✅ Bewerbungsphase wurde geschlossen."
            });
        }


        // ======================
        // GEBURTSTAG
        // ======================
        if (interaction.commandName === "geburtstag") {

            const datum = interaction.options.getString("datum");
            const geparst = parseDatum(datum);

            if (!geparst) {
                return interaction.reply({
                    content: "❌ Bitte gib dein Datum im Format TT.MM an, z. B. `24.12` für den 24. Dezember.",
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            try {
                const person = interaction.options.getUser("person") || interaction.user;

                if (person.bot) return interaction.editReply({ content: "❌ Für Bots geht das nicht." });

                await setzeGeburtstag(interaction.guild, person.id, geparst.tag, geparst.monat);

                return interaction.editReply({
                    content: person.id === interaction.user.id
                        ? "✅ Dein Geburtstag wurde gespeichert!"
                        : `✅ Der Geburtstag von <@${person.id}> wurde eingetragen!`
                });
            } catch (error) {
                return interaction.editReply({ content: "❌ Fehler: " + error.message });
            }
        }


        // ======================
        // ANKÜNDIGUNG
        // ======================
        if (interaction.commandName === "ankündigung") {

            const text = interaction.options.getString("text");

            if (!config.ankuendigungsKanal || config.ankuendigungsKanal === "HIER_KANAL_ID_EINTRAGEN") {
                return interaction.reply({
                    content: "❌ Kein Ankündigungs-Kanal in config.js eingetragen.",
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            const kanal = await interaction.guild.channels.fetch(config.ankuendigungsKanal);

            const embed = new EmbedBuilder()
                .setTitle("📢 Ankündigung")
                .setDescription(text)
                .setColor(0x3498db)
                .setTimestamp();

            const nachricht = await kanal.send({
                content: `<@&${config.bürgerRolle}>`,
                embeds: [embed]
            });

            await nachricht.react("✅");

            return interaction.editReply({ content: "✅ Ankündigung wurde gepostet." });
        }


        // ======================
        // TEAMBESPRECHUNG
        // ======================
        if (interaction.commandName === "teambesprechung") {

            const datum = interaction.options.getString("datum");
            const ort = interaction.options.getString("ort");
            const uhrzeit = interaction.options.getString("uhrzeit");
            const info = interaction.options.getString("info");

            if (!config.teambesprechungKanal || config.teambesprechungKanal === "HIER_KANAL_ID_EINTRAGEN") {
                return interaction.reply({
                    content: "❌ Kein Teambesprechungs-Kanal in config.js eingetragen.",
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            const kanal = await interaction.guild.channels.fetch(config.teambesprechungKanal);

            const embed = new EmbedBuilder()
                .setTitle("🗓️ Teambesprechung")
                .setColor(0x9b59b6)
                .addFields(
                    { name: "Datum", value: datum, inline: true },
                    { name: "Uhrzeit", value: uhrzeit || "Noch offen", inline: true },
                    { name: "Ort", value: ort }
                )
                .setDescription(info || "Bitte reagiert mit ✅ oder ❌, ob ihr teilnehmen könnt.")
                .setTimestamp();

            const nachricht = await kanal.send({
                content: `<@&${config.bürgerRolle}>`,
                embeds: [embed]
            });

            await nachricht.react("✅");
            await nachricht.react("❌");

            await interaction.guild.members.fetch();

            const mitarbeiterRolle = interaction.guild.roles.cache.get(config.mitarbeiterRolle);

            let dmErfolgreich = 0;
            let dmFehlgeschlagen = 0;

            if (mitarbeiterRolle) {

                for (const [, mitglied] of mitarbeiterRolle.members) {

                    try {
                        await mitglied.send(
                            `Hallo ${mitglied.displayName},\n\n` +
                            `wir haben bald eine Teambesprechung am **${datum}**` +
                            (uhrzeit ? ` um **${uhrzeit}**` : "") +
                            ` bei **${ort}**.\n` +
                            (info ? `${info}\n\n` : "\n") +
                            `Kommst du oder kommst du nicht? Falls du nicht kommen kannst, melde dich bitte im Kanal ab.`
                        );
                        dmErfolgreich++;
                    } catch (error) {
                        dmFehlgeschlagen++;
                    }
                }
            }

            return interaction.editReply({
                content:
                    `✅ Teambesprechung wurde gepostet. ${dmErfolgreich} Mitarbeiter per DM benachrichtigt` +
                    (dmFehlgeschlagen > 0 ? `, ${dmFehlgeschlagen} DMs fehlgeschlagen (evtl. DMs deaktiviert).` : ".")
            });
        }


        // ======================
        // ABMELDUNG
        // ======================
        if (interaction.commandName === "abmeldung") {

            const vonInput = interaction.options.getString("von");
            const bisInput = interaction.options.getString("bis");
            const grund = interaction.options.getString("grund");

            const vonDatum = parseDatumMitJahr(vonInput, 0, 0);
            const bisDatum = parseDatumMitJahr(bisInput, 23, 59);

            if (!vonDatum || !bisDatum) {
                return interaction.reply({
                    content: "❌ Bitte gib beide Daten im Format TT.MM.JJJJ an.",
                    ephemeral: true
                });
            }

            if (bisDatum <= vonDatum) {
                return interaction.reply({
                    content: "❌ Das 'bis'-Datum muss nach dem 'von'-Datum liegen.",
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            const eintrag = {
                id: interaction.user.id,
                vonUnix: Math.floor(vonDatum.getTime() / 1000),
                bisUnix: Math.floor(bisDatum.getTime() / 1000),
                grund
            };

            const kanal = await aktualisiereAbmeldeliste(interaction.guild, eintrag);

            if (!kanal) {
                return interaction.editReply({ content: "❌ Kein Abmeldungs-Kanal in config.js eingetragen." });
            }

            try {
                await abmeldearchiv.eintragen(interaction.guild, eintrag);
            } catch (error) {
                console.error("Abmelde-Archiv fehlgeschlagen:", error.message);
                syslog.log(interaction.guild, "Abmelde-Archiv fehlgeschlagen", error.message);
            }

            // automatisch in die Personalakte
            try {
                await akten.statusEintrag(interaction.guild, interaction.user.id, "abm",
                    `Abgemeldet von <t:${eintrag.vonUnix}:d> bis <t:${eintrag.bisUnix}:d>.\n**Grund:** ${grund || "–"}`);
            } catch (error) {
                console.error("Abmeldung in Akte fehlgeschlagen:", error.message);
            }

            return interaction.editReply({ content: "✅ Deine Abmeldung wurde eingetragen." });
        }


        // ======================
        // BEWERBUNGSGESPRÄCH
        // ======================
        if (interaction.commandName === "gespräch") {

            let bewerber = interaction.options.getMember("bewerber");

            if (!bewerber) {
                const ticketInfo = /^ticket\|bewerbung\|(\d+)$/.exec(interaction.channel?.topic || "");
                if (ticketInfo) bewerber = await interaction.guild.members.fetch(ticketInfo[1]).catch(() => null);
            }

            if (!bewerber) {
                return interaction.reply({
                    content: "❌ Bitte wähle einen Bewerber aus (oder führe den Befehl in einem Bewerbungs-Ticket aus).",
                    ephemeral: true
                });
            }
            const datum = interaction.options.getString("datum");
            const uhrzeit = interaction.options.getString("uhrzeit");
            const ort = interaction.options.getString("ort");

            const termin = parseDatumUndUhrzeit(datum, uhrzeit);

            if (!termin) {
                return interaction.reply({
                    content: "❌ Bitte gib Datum im Format TT.MM.JJJJ und Uhrzeit im Format HH:MM an.",
                    ephemeral: true
                });
            }

            if (termin.getTime() <= Date.now()) {
                return interaction.reply({
                    content: "❌ Der Termin muss in der Zukunft liegen.",
                    ephemeral: true
                });
            }

            if (!config.bewerbungsgespraecheKanal || config.bewerbungsgespraecheKanal === "HIER_KANAL_ID_EINTRAGEN") {
                return interaction.reply({
                    content: "❌ Kein Kanal für Bewerbungsgespräche in config.js eingetragen.",
                    ephemeral: true
                });
            }

            await interaction.deferReply({ ephemeral: true });

            const terminUnix = Math.floor(termin.getTime() / 1000);
            const kanal = await interaction.guild.channels.fetch(config.bewerbungsgespraecheKanal);
            const markerText = `diamond-taxi-gespraech|${terminUnix}|${bewerber.id}`;

            const embed = new EmbedBuilder()
                .setTitle("🗣️ Bewerbungsgespräch geplant")
                .setColor(0x2980b9)
                .addFields(
                    { name: "Bewerber", value: `<@${bewerber.id}>`, inline: true },
                    { name: "Mitarbeiter", value: `<@${interaction.user.id}>`, inline: true },
                    { name: "Termin", value: `<t:${terminUnix}:F> (<t:${terminUnix}:R>)` },
                    { name: "Ort", value: ort },
                    { name: "Erinnerung", value: "❌ Noch nicht gesendet" }
                )
                .setFooter({ text: markerText })
                .setTimestamp();

            await kanal.send({ embeds: [embed] });

            try {
                await interaction.user.send(
                    `📋 Du hast ein Bewerbungsgespräch eingetragen:\n\n` +
                    `**Bewerber:** <@${bewerber.id}>\n` +
                    `**Termin:** <t:${terminUnix}:F> (<t:${terminUnix}:R>)\n` +
                    `**Ort:** ${ort}`
                );
            } catch (error) {
                console.error("Bestätigungs-DM an Mitarbeiter fehlgeschlagen:", error.message);
            }

            try {
                await bewerber.send(
                    `🚕💎 Hallo! Dein Bewerbungsgespräch bei Diamond Taxi wurde eingetragen.\n\n` +
                    `**Termin:** <t:${terminUnix}:F> (<t:${terminUnix}:R>)\n` +
                    `**Ort:** ${ort}\n` +
                    `**Ansprechpartner:** <@${interaction.user.id}>\n\n` +
                    `Bitte sei pünktlich – wir freuen uns auf das Gespräch mit dir!`
                );
            } catch (error) {
                console.error("Einladungs-DM an Bewerber fehlgeschlagen:", error.message);
            }

            return interaction.editReply({
                content: "✅ Bewerbungsgespräch wurde eingetragen und beide Seiten per DM informiert."
            });
        }


        // ======================
        // SANKTION (ausstellen / bezahlt)
        // ======================
        if (interaction.commandName === "sanktion") {

            const sub = interaction.options.getSubcommand();


            if (sub === "ausstellen") {

                const zielUser = interaction.options.getUser("mitarbeiter");
                const fristInput = interaction.options.getString("frist");

                let fristUnix = null;

                if (fristInput) {

                    const fristDatum = parseDatumMitJahr(fristInput, 23, 59);

                    if (!fristDatum) {
                        return interaction.reply({
                            content: "❌ Bitte gib die Frist im Format TT.MM.JJJJ an, z. B. `30.07.2026`.",
                            ephemeral: true
                        });
                    }

                    fristUnix = Math.floor(fristDatum.getTime() / 1000);
                }

                return sanktionen.starteEntwurf(interaction, zielUser.id, fristUnix);
            }


            if (sub === "strikes") {

                const zielUser = interaction.options.getUser("mitarbeiter");

                return sanktionen.zeigeStrikes(interaction, zielUser.id);
            }


            if (sub === "bezahlt") {

                const zielMitglied = interaction.options.getMember("mitarbeiter");

                await interaction.deferReply({ ephemeral: true });

                if (!config.sanktionsKanal || config.sanktionsKanal === "HIER_KANAL_ID_EINTRAGEN") {
                    return interaction.editReply({ content: "❌ Kein Sanktions-Kanal in config.js eingetragen." });
                }

                const kanal = await interaction.guild.channels.fetch(config.sanktionsKanal);
                const nachrichten = await kanal.messages.fetch({ limit: 100 });

                const offeneSanktionen = nachrichten.filter(msg =>
                    msg.author.id === interaction.guild.client.user.id &&
                    msg.embeds[0]?.footer?.text?.startsWith(`diamond-taxi-sanktion-offen-${zielMitglied.id}-`)
                );

                if (offeneSanktionen.size === 0) {
                    return interaction.editReply({ content: "ℹ️ Keine offene Sanktion für diesen Mitarbeiter gefunden." });
                }

                for (const msg of offeneSanktionen.values()) {

                    const altesEmbed = msg.embeds[0];

                    const neueFelder = altesEmbed.fields.map(f =>
                        f.name === "Status"
                            ? { name: "Status", value: "✅ Bezahlt" }
                            : { name: f.name, value: f.value, inline: f.inline }
                    );

                    const neuesEmbed = EmbedBuilder.from(altesEmbed)
                        .setColor(0x2ecc71)
                        .setFields(neueFelder)
                        .setFooter({ text: altesEmbed.footer.text.replace("-offen-", "-bezahlt-") });

                    await msg.edit({ embeds: [neuesEmbed] });
                }

                await akten.sanktionBezahlt(interaction.guild, zielMitglied.id);

                return interaction.editReply({
                    content: `✅ ${offeneSanktionen.size} Sanktion(en) für <@${zielMitglied.id}> als bezahlt markiert.`
                });
            }

            return;
        }


        // ======================
        // FAHRTENBUCH
        // ======================
        if (interaction.commandName === "fahrtenbuch") {
            return fahrtenbuch.handleBefehl(interaction);
        }

        if (interaction.commandName === "ticket" || interaction.commandName === "bewerbung") {
            return tickets.handleBefehl(interaction);
        }

        if (interaction.commandName === "antibot") {
            return antibot.handleBefehl(interaction);
        }


        if (interaction.commandName === "personalakte") return akten.starten(interaction, berichtHelfer);
        if (interaction.commandName === "eintrag") return akten.eintragBefehl(interaction);
        if (interaction.commandName === "freigeben") return akten.freigeben(interaction);
        if (interaction.commandName === "self-info") return akten.selfInfo(interaction);
        if (interaction.commandName === "auszahlung") return akten.auszahlungBezahlt(interaction);
        if (interaction.commandName === "leitungsgespräch") return leitungsGespraech(interaction);
        if (interaction.commandName === "auftrag") return auftragsbuch.handleBefehl(interaction);
        if (interaction.commandName === "werbung") return werbung.handleBefehl(interaction);
        if (interaction.commandName === "event") return eventmodul.handleBefehl(interaction);
        if (interaction.commandName === "eventtest") return eventmodul.oeffne(interaction, true);
        if (interaction.commandName === "lose") return eventmodul.loseBefehl(interaction);
        if (interaction.commandName === "flugschein") return flugschein.handleBefehl(interaction);
        if (interaction.commandName === "casino") return kooperation.schliesse(interaction);
        if (interaction.commandName === "statistik") return monatsbericht.handleBefehl(interaction, berichtHelfer);
        if (interaction.commandName === "kummerkasten") return kummerkasten.senden(interaction);
        if (interaction.commandName === "hausverbot") return hausverbot.ausstellen(interaction);
        if (interaction.commandName === "hausverbotsliste") return hausverbot.liste(interaction);
        if (interaction.commandName === "ausbilder") return ausbilder.handleBefehl(interaction);


        const user = interaction.options.getMember("mitarbeiter");


        async function entferneRang(user) {
            for (const rolleID of Object.values(config.rollen)) {

                if (rolleID === config.bürgerRolle) continue;

                const rolle = interaction.guild.roles.cache.get(rolleID);

                if (rolle && user.roles.cache.has(rolleID)) {
                    await user.roles.remove(rolle);
                }
            }
        }


        async function gebeRang(user, rang) {

            const rollenID = config.rollen[rang];

            if (!rollenID) {
                throw new Error(`Rang existiert nicht in config.js: ${rang}`);
            }

            const rolle = interaction.guild.roles.cache.get(rollenID);

            if (!rolle) {
                throw new Error(`Discord Rolle nicht gefunden: ${rang}`);
            }

            await user.roles.add(rolle);

            const mitarbeiter = interaction.guild.roles.cache.get(config.mitarbeiterRolle);

            if (mitarbeiter) {
                await user.roles.add(mitarbeiter);
            }

            if (config.leitungsebene.includes(rollenID)) {

                const leitung = interaction.guild.roles.cache.get(config.leitungRolle);

                if (leitung) {
                    await user.roles.add(leitung);
                }

            } else {

                const leitung = interaction.guild.roles.cache.get(config.leitungRolle);

                if (leitung && user.roles.cache.has(config.leitungRolle)) {
                    await user.roles.remove(leitung);
                }

            }
        }



        // ======================
        // EINSTELLUNG
        // ======================

        if (interaction.commandName === "einstellung") {

            const rang = interaction.options.getString("rang");
            const grund = interaction.options.getString("grund");


            await gebeRang(user, rang);

            const zusatz = interaction.options.getString("zusatzrolle");
            const zusatzId = zusatz ? config.zusatzRollen[zusatz] : null;

            if (zusatzId) await user.roles.add(zusatzId);


            try {
                await user.send(
                    `🚕💎 Herzlich willkommen bei Diamond Taxi!\n\n` +
                    `Wir freuen uns, dass du dich bei uns beworben hast – du wurdest jetzt herzlich als **${rang}** angenommen!\n\n` +
                    `Bei Fragen kannst du dich jederzeit an uns wenden.`
                );
            } catch (error) {
                console.error("Willkommens-DM fehlgeschlagen:", error.message);
            }


            const embed = new EmbedBuilder()
                .setTitle("🚕💎 Einstellung")
                .setDescription(
                    `Herzlich willkommen <@${user.id}>!\n\n` +
                    `Du wurdest als **${rang}** eingestellt` + (zusatz ? ` und trittst zusätzlich dem **${zusatz}** bei.` : ".") + `\n\n` +
                    `**Grund:** ${grund}\n\n` +
                    `Wir wünschen dir viel Erfolg bei Diamond Taxi!`
                )
                .setTimestamp();


            await interaction.reply({ embeds: [embed] });

            if (interaction.channelId !== config.teamUpdateKanal) {
                await require("./teamupdate.js").einstellung(interaction.guild, user.id, rang + (zusatz ? ` + ${zusatz}` : ""), grund, interaction.user.id);
            }

            try {
                await aktualisiereTeamliste(interaction.guild);
            } catch (error) {
                console.error("Teamliste-Update fehlgeschlagen:", error.message);
            }

            await akten.legeAn(interaction.guild, user, { rang, grund, von: interaction.user.id });

            return;
        }



        // ======================
        // BEFÖRDERUNG
        // ======================

        if (interaction.commandName === "beförderung") {

            const rang = interaction.options.getString("rang");
            const nachricht = interaction.options.getString("nachricht");
            const lob = interaction.options.getString("lob");


            await entferneRang(user);
            await gebeRang(user, rang);

            const zusatz = interaction.options.getString("zusatzrolle");
            const zusatzId = zusatz ? config.zusatzRollen[zusatz] : null;

            if (zusatzId) await user.roles.add(zusatzId);


            const text =
                nachricht ||
                lob ||
                "Wir wünschen dir weiterhin viel Erfolg bei Diamond Taxi!";


            const embed = new EmbedBuilder()
                .setTitle("🚕💎 Beförderung")
                .setDescription(
                    `Herzlichen Glückwunsch <@${user.id}>!\n\n` +
                    `Du wurdest zum **${rang}** befördert` + (zusatz ? ` und trittst zusätzlich dem **${zusatz}** bei.` : ".") + `\n\n` +
                    `**Nachricht der Leitung:**\n${text}`
                )
                .setTimestamp();


            await interaction.reply({ embeds: [embed] });

            try {
                await aktualisiereTeamliste(interaction.guild);
            } catch (error) {
                console.error("Teamliste-Update fehlgeschlagen:", error.message);
            }

            await ausbilder.rangHinweis(interaction.guild, user, rang);

            await akten.statusEintrag(interaction.guild, user.id, "bef",
                `Befördert zum **${rang}**.` + ((nachricht || lob) ? `\n${nachricht || lob}` : ""));

            return;
        }



        // ======================
        // DEGRADIERUNG
        // ======================

        if (interaction.commandName === "degradierung") {

            const rang = interaction.options.getString("rang");
            const grund = interaction.options.getString("grund");


            await entferneRang(user);
            await gebeRang(user, rang);


            const embed = new EmbedBuilder()
                .setTitle("⚠️ Degradierung")
                .setDescription(
                    `<@${user.id}> wurde auf **${rang}** gesetzt.\n\n` +
                    `**Grund:** ${grund}`
                )
                .setTimestamp();


            await interaction.reply({ embeds: [embed] });

            try {
                await aktualisiereTeamliste(interaction.guild);
            } catch (error) {
                console.error("Teamliste-Update fehlgeschlagen:", error.message);
            }

            await akten.statusEintrag(interaction.guild, user.id, "deg", `Degradiert auf **${rang}**.\n**Grund:** ${grund}`);

            return;
        }



        // ======================
        // KÜNDIGUNG
        // ======================

        if (interaction.commandName === "kündigung") {

            const grund = interaction.options.getString("grund");

            const kuendigungRang = Object.keys(config.rollen).find(n => user.roles.cache.has(config.rollen[n])) || null;

            try {
                await user.send(
                    `Schade, dass du uns verlässt.\n\n` +
                    `Trotzdem wünscht dir das Diamond Taxi und Tommy Elechandro viel Erfolg für deine Zukunft!`
                );
            } catch (error) {
                console.error("Abschieds-DM fehlgeschlagen:", error.message);
            }


            await entferneRang(user);

            for (const zid of Object.values(config.zusatzRollen)) {
                if (user.roles.cache.has(zid)) await user.roles.remove(zid);
            }


            const mitarbeiter = interaction.guild.roles.cache.get(config.mitarbeiterRolle);

            if (mitarbeiter && user.roles.cache.has(config.mitarbeiterRolle)) {
                await user.roles.remove(mitarbeiter);
            }


            const leitung = interaction.guild.roles.cache.get(config.leitungRolle);

            if (leitung && user.roles.cache.has(config.leitungRolle)) {
                await user.roles.remove(leitung);
            }


            const embed = new EmbedBuilder()
                .setTitle("❌ Kündigung")
                .setDescription(
                    `<@${user.id}> wurde aus Diamond Taxi entfernt.\n\n` +
                    `**Grund:** ${grund}`
                )
                .setTimestamp();


            await interaction.reply({ embeds: [embed] });

            if (interaction.channelId !== config.teamUpdateKanal) {
                await require("./teamupdate.js").kuendigung(interaction.guild, user.id, user.displayName, kuendigungRang, grund);
            }

            try {
                await aktualisiereTeamliste(interaction.guild);
            } catch (error) {
                console.error("Teamliste-Update fehlgeschlagen:", error.message);
            }

            await akten.schliesse(interaction.guild, user.id, grund);
            await sanktionen.markiereAlleBezahlt(interaction.guild, user.id);

            return;
        }



    } catch (error) {

        console.error(error);

        if (interaction.guild) {
            syslog.log(interaction.guild, `Fehler bei ${interaction.commandName ? "/" + interaction.commandName : interaction.customId}`, error.stack || error.message);
        }

        const fehlerNachricht = "❌ Fehler: " + error.message;

        try {

            if (interaction.deferred || interaction.replied) {
                await interaction.editReply({ content: fehlerNachricht });
            } else {
                await interaction.reply({ content: fehlerNachricht, ephemeral: true });
            }

        } catch (zweiterFehler) {
            console.error("Fehlermeldung konnte nicht gesendet werden:", zweiterFehler.message);
        }
    }
};


handleInteraction.pruefeGeburtstage = pruefeGeburtstage;
handleInteraction.bereinigeAbmeldungen = bereinigeAbmeldungen;
handleInteraction.posteTagesZitat = posteTagesZitat;
handleInteraction.posteNachtstunden = posteNachtstunden;
handleInteraction.posteFahrtenRechnung = fahrtenbuch.posteWochenRechnung;
handleInteraction.sendeSanktionsErinnerungen = sanktionen.sendeFristErinnerungen;

const berichtHelfer = { holeStempelNachrichten, parseStempelNachricht, findeMitgliedNachName, montagDieserWoche };
handleInteraction.posteAuszahlung = guild => auszahlung.posteAuszahlung(guild, berichtHelfer);
handleInteraction.posteWochenbericht = guild => berichte.posteWochenbericht(guild, berichtHelfer);
handleInteraction.posteMonatsauswertung = async guild => { await monatsbericht.posteFahrerDesMonats(guild, berichtHelfer); await monatsbericht.posteStatistik(guild, berichtHelfer); };
handleInteraction.aktualisiereFlugscheine = flugschein.aktualisiere;
handleInteraction.freitagsAbschluss = guild => require("./autozahlung.js").laufe(guild);
handleInteraction.eventTick = eventmodul.tick;
handleInteraction.eventTestErledigt = eventmodul.istTestErledigt;
handleInteraction.kapazitaetScan = guild => tickets.aktualisiereKapazitaet(guild, true);
handleInteraction.posteFahrerDerWoche = guild => berichte.posteFahrerDerWoche(guild, berichtHelfer);

// Neue Nachrichten: Anti-Bot-Kanal (Auto-Bann) und Bewerbungs-Tickets (Ausweis-Bilder)
handleInteraction.handleNachricht = async message => {
    if (await kummerkasten.handleNachricht(message)) return;
    if (await antibot.pruefeNachricht(message)) return;
    await tickets.handleNachricht(message);
};
handleInteraction.ladeFahrtenbuch = fahrtenbuch.lade;
handleInteraction.kooperationTick = kooperation.tick;
handleInteraction.werbungCheck = werbung.check;
handleInteraction.mitarbeiterVerlassen = mitarbeiterVerlassen;
handleInteraction.aktualisiereAbmeldearchiv = abmeldearchiv.aktualisiere;
handleInteraction.aktualisiereHausverbote = hausverbot.aktualisiereListe;
handleInteraction.ausbilderWochenAbfrage = ausbilder.wochenAbfrage;
handleInteraction.pruefeGespraechsErinnerungen = pruefeGespraechsErinnerungen;

module.exports = handleInteraction;
