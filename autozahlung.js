const { EmbedBuilder } = require("discord.js");
const config = require("./config.js");
const fahrtenbuch = require("./fahrtenbuch.js");
const sanktionen = require("./sanktionen.js");

// ======================================================
// FREITAGS-ABSCHLUSS (automatische Bezahlung)
// Jeden Freitag (ab 12 Uhr) gilt alles, was VOR Montag 01:00 dieser Woche war, als bezahlt:
//   - offene Fahrten (Bonus/Abgabe)
//   - Stunden-Sonderzahlung, Nachtschicht, Casino aus der Personalakte
//   - offene Sanktionen von Personen, die gekündigt wurden / den Server verlassen haben (werden nicht mehr verfolgt)
// Ausnahmen:
//   - Wer im Zeitraum abgemeldet ist: wird nicht automatisch bezahlt (bleibt offen)
//   - Wer mehr als 250.000 $ offen hat: bekommt es eine Woche später (Stichtag 7 Tage früher)
// Marker im Sonderzahlungs-Kanal verhindert Doppel-Ausführung.
// ======================================================

const a = config.autoBezahlung;
const WOCHE = 7 * 24 * 3600 * 1000;
let laeuft = false;

const geld = n => n.toLocaleString("de-DE") + " $";
const datum = ms => new Date(ms).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function montag(jetzt) {
    const d = new Date(jetzt);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    d.setHours(1, 0, 0, 0);
    return d;
}

function key(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function laufe(guild, erzwingen = false) {

    if (!a || laeuft) return null;

    const jetzt = new Date();
    const tag = jetzt.getDay();

    if (!erzwingen && !((tag === a.wochentag && jetzt.getHours() >= a.stunde) || tag === 6 || tag === 0)) return null;

    const sonder = await guild.channels.fetch(config.fahrtenbuch.sonderzahlungKanal);
    const cutoff = montag(jetzt);
    const marker = `diamond-taxi-autobezahlt-${key(cutoff)}`;

    if (!erzwingen) {
        const letzte = await sonder.messages.fetch({ limit: 30 });
        if (letzte.some(m => m.author.id === guild.client.user.id && m.embeds[0]?.footer?.text === marker)) return null;
    }

    laeuft = true;

    try {
        const akten = require("./akten.js");
        const berichte = require("./berichte.js");

        await fahrtenbuch.lade(guild);
        await guild.members.fetch();

        const abgemeldet = await berichte.holeAbgemeldete(guild);
        const mitarbeiterIds = new Set(
            [...(guild.roles.cache.get(config.mitarbeiterRolle)?.members.values() || [])].map(m => m.id));

        const offeneFahrten = fahrtenbuch.alleFahrten().filter(t => t.status === "O");
        const uids = new Set([...mitarbeiterIds, ...offeneFahrten.map(t => t.uid)]);

        const ergebnis = [];
        const uebersprungen = [];
        const verschoben = [];

        for (const uid of uids) {

            if (abgemeldet.has(uid) && mitarbeiterIds.has(uid)) { uebersprungen.push(uid); continue; }

            const ehemalig = !mitarbeiterIds.has(uid);

            const fahrtenBis = ms => offeneFahrten.filter(t => t.uid === uid && t.status === "O" && t.ts < ms);
            const summe = async ms => fahrtenBis(ms).reduce((x, t) => x + t.bonus, 0) +
                (ehemalig ? 0 : (await akten.wochenOffen(guild, uid, ms, false, "")).summe);

            let grenze = cutoff.getTime();

            if (!ehemalig && await summe(grenze) > a.grenze) {
                grenze -= WOCHE;
                verschoben.push(uid);
            }

            const trips = fahrtenBis(grenze);
            let fahrtBonus = 0;

            if (trips.length) {
                const s = await fahrtenbuch.markiereBezahlt(guild, trips, guild.client.user.id);
                fahrtBonus = s.bonus;
            }

            let wochen = 0;
            if (!ehemalig) {
                wochen = (await akten.wochenOffen(guild, uid, grenze, true, "Automatisch bezahlt (Freitags-Abschluss).")).summe;
            }

            if (trips.length || wochen) ergebnis.push({ uid, trips: trips.length, fahrtBonus, wochen });
        }

        // Sanktionen von Gekündigten / Ausgetretenen: werden nicht mehr verfolgt
        let sanktionenErledigt = 0;
        try {
            const u = await sanktionen.holeUebersicht(guild);
            const ids = [...new Set(u.offen.map(s => s.uid))].filter(id => !mitarbeiterIds.has(id));
            for (const id of ids) sanktionenErledigt += await sanktionen.markiereAlleBezahlt(guild, id) || 0;
        } catch (error) {
            console.error("Auto-Bezahlung Sanktionen fehlgeschlagen:", error.message);
        }

        const gesamt = ergebnis.reduce((x, e) => x + e.fahrtBonus + e.wochen, 0);
        const zeilen = ergebnis
            .sort((x, y) => (y.fahrtBonus + y.wochen) - (x.fahrtBonus + x.wochen))
            .map(e => `<@${e.uid}> – ${e.trips} Fahrt(en) (${geld(e.fahrtBonus)})${e.wochen ? ` + Wochen-Beträge ${geld(e.wochen)}` : ""}`);

        const beschreibung =
            `Alles vor **${datum(cutoff.getTime())}** wurde automatisch als bezahlt markiert.\n\n` +
            (zeilen.length ? zeilen.join("\n") : "Es gab nichts zu bezahlen.") +
            `\n\n💰 Gesamt: **${geld(gesamt)}**` +
            (verschoben.length ? `\n⏳ Über ${geld(a.grenze)} (eine Woche später): ${verschoben.map(u => `<@${u}>`).join(", ")}` : "") +
            (uebersprungen.length ? `\n🏖️ Abgemeldet (nicht automatisch bezahlt): ${uebersprungen.map(u => `<@${u}>`).join(", ")}` : "") +
            (sanktionenErledigt ? `\n⚖️ Sanktionen von Gekündigten/Ausgetretenen abgeschlossen: ${sanktionenErledigt}` : "");

        await sonder.send({
            embeds: [new EmbedBuilder()
                .setTitle("🧾 Freitags-Abschluss – automatisch bezahlt")
                .setColor(0x2ecc71)
                .setDescription(beschreibung.slice(0, 4000))
                .setFooter({ text: marker })
                .setTimestamp()]
        });

        return true;

    } catch (error) {
        console.error("Freitags-Abschluss fehlgeschlagen:", error.message);
        return null;
    } finally {
        laeuft = false;
    }
}

module.exports = { laufe };
