module.exports = {

    // Server (Guild) ID
    serverId: "1457890146753183918",

    // Rollen
    mitarbeiterRolle: "1482761223497056369",
    leitungRolle: "1489698355507499169",

    // Bürgerrolle: wird vom Bot NIEMALS entfernt oder verändert.
    bürgerRolle: "1577227690988146871",

    // Kanäle
    teamUpdateKanal: "1457892182793916427",          // Teamliste + Befehle (Einstellung/Beförderung/Degradierung)
    teamUpdatesAutoKanal: "1457892233461104752",     // hier postet NUR der Bot automatisch (Kündigung, Einstellung per Ticket, Austritt)
    bewerbungsKanal: "1457892159343558738",
    geburtstagsKanal: "1577995228646998097",
    ankuendigungsKanal: "1485668552772948091",
    teambesprechungKanal: "1490706705288396922",
    sanktionsKanal: "1489645535907549235",
    abmeldungKanal: "1483115051995889726",
    zitatKanal: "1531874677277065306",

    // Stempeluhr-Auswertung
    stempeluhrKanal: "1457892980814905579",
    stundenTop3Kanal: "1572310873207214090",
    nachtschichtKanal: "1493262902805921924",
    bewerbungsgespraecheKanal: "1573018364337463447",

    // Bewerbungsphase-Bilder: Kanal + Nachrichten-ID, wo du die 2 Bilder hochgeladen hast.
    // Der Bot holt sich darüber jedes Mal einen frischen, gültigen Bild-Link
    // (die von dir kopierten CDN-Links laufen sonst nach ca. 24h ab).
    bewerbungsphaseBilderKanal: "1530138668755583027",
    bewerbungsphaseNachrichtOffenID: "1531642017635893420",
    bewerbungsphaseNachrichtGeschlossenID: "1531641821116240082",


    // Leitungsebene: alle Ränge von CEO bis Ausbildungsleitung (wird automatisch aus "rollen" gebaut, siehe unten)
    leitungsebeneRaenge: ["CEO", "Geschäftsleitung", "Personalleitung", "Ausbildungsleitung"],


    // Alle Diamond Taxi Ränge (Reihenfolge = Anzeige-Reihenfolge in der Teamliste, oben zuerst)
    rollen: {

        "CEO": "1457890985567846410",
        "Geschäftsleitung": "1457891019843436757",
        "Personalleitung": "1482761218832863352",
        "Ausbildungsleitung": "1482761216232525824",
        "Ausbilder": "1482761157784633436",
        "Elite Fahrer": "1482760987885965504",
        "Senior Fahrer": "1457891088085028928",
        "Diamond Fahrer": "1457891115700064427",
        "Taxi Fahrer": "1457891175129415822",
        "Diplomfahrer": "1457891223695130755",
        "Azubi": "1457891276505747610",
        "Praktikant": "1457892267099422762"

    },


    // System-Log (Fehler des Bots landen hier)
    systemLogKanal: "1566531885801152685",


    // ======================
    // Anti-Bot-Kanal (Honeypot)
    // ======================
    antiBot: {
        kanal: "1572930566171656232",
        logKanal: "1482766954509893796",   // Ban-Log
        nachrichtenLoeschenStunden: 24     // beim Bann werden die Nachrichten der letzten X Stunden gelöscht
    },


    // ======================
    // Tickets & Bewerbungen
    // ======================
    tickets: {
        logKanal: "1482766954509893796",            // Verläufe der Support-Tickets
        bewerbungsLogKanal: "1573023684073881732",  // Verläufe der Bewerbungs-Tickets
        supportKategorie: "1493261867039195236",    // Kategorie, in der Support-Tickets angelegt werden
        bewerbungKategorie: "1457892068440674316",  // Kategorie, in der Bewerbungs-Tickets angelegt werden
        ausweisKanal: "1530129572941795499"         // hierhin leitet der Bot Personalausweis/Führerschein-Bilder weiter
    },


    // ======================
    // Berichte (sonntags 20 Uhr)
    // ======================
    berichte: {
        kanal: "1566531873981603880",   // Wochenbericht + Inaktivitäts-Liste (nur Leitung)
        mindestStunden: 5               // darunter gilt ein Mitarbeiter als inaktiv (Leitungsebene ausgenommen)
    },


    // ======================
    // Fahrtenbuch
    // ======================
    fahrtenbuch: {
        kanal: "1457893055729504289",              // hier postet /fahrtenbuch senden das Panel
        logKanal: "1572342391820783667",           // hier landet jede Fahrt (dient gleichzeitig als Speicher!)
        sonderzahlungKanal: "1572342480123461874", // Sonntag 15 Uhr: Rechnung, Sonntag 20 Uhr: Stempeluhr-Bonus

        bonus: { min: 1000, max: 3000, schritt: 10, arten: ["taxi", "tour"] },   // Zufalls-Bonus pro Fahrt (fair verteilt), Limousine/Bus = 0
        // Limousinen-Preise (Selbstfahrer / mit Chauffeur). Extras wie Champagner kosten extra.
        limoPreise: {
            s30: { label: "Selbstfahrer · 30 Minuten", preis: 180000 },
            s60: { label: "Selbstfahrer · 1 Stunde", preis: 250000 },
            s60p: { label: "Selbstfahrer · über 1 Stunde", preis: 400000 },
            c30: { label: "Chauffeur · 30 Minuten", preis: 280000 },
            c60: { label: "Chauffeur · 1 Stunde", preis: 520000 },
            c60p: { label: "Chauffeur · über 1 Std. (je 30 Min +300.000)", preis: 820000 }
        },
        limoAbgabeStelle: { rolle: "1489698355507499169", person: "1029767140561129522" },   // hier wird das Geld abgegeben
        abgabeAnteil: 0.85,                                        // 85 % der Limousinen-Einnahmen gehen an die Firma
        loeschFensterStunden: 8                                    // Fahrten dürfen nur so lange gelöscht werden
    },


    // ======================
    // Wöchentlicher Stempeluhr-Bonus (Top 5, Sonntag 15 Uhr)
    // ======================
    stempelBonus: {
        schrittStunden: 10,             // Platz 1-3: je volle 10 Stunden ...
        betragProSchritt: 100000,       // ... 100.000 $ (unter 10 Std. gibt es nichts)
        maximum: 1000000,               // Obergrenze
        platz45Basis: 50000,            // Platz 4 und 5
        nahMinuten: 15,                 // höchstens so viele Minuten hinter dem Platz davor ...
        nahBetrag: 100000,              // ... = 100.000 $
        sehrNahMinuten: 10,             // höchstens so viele Minuten hinter Platz 3 ...
        sehrNahAnteil: 0.9              // ... = 90 % vom Bonus von Platz 3
    },


    // Wöchentliche Auszahlung (Sonntag 15 Uhr)
    auszahlung: {
        nachtSatzPro30Min: 25000        // Nachtschicht-Zuschlag (01-07 Uhr) pro angefangene 30 Minuten
    },


    // ======================
    // Strike-System
    // ======================
    // Personalakten: pro Mitarbeiter ein privater Kanal (nur Leitungsebene)
    akten: {
        kategorie: "1574170322360471643",      // aktive Personalakten
        geschlossen: "1574170393743331348"     // geschlossene Akten (gekündigte Mitarbeiter)
    },

    // Kummerkasten: anonymes / namentliches Anliegen an Tommy
    kummerkasten: {
        tommyId: "1029767140561129522",
        kategorie: "1574174914158526636",      // Fall-Kanäle werden hier erstellt (nur Tommy sieht sie)
        logKanal: ""                           // optional: Kanal-ID für die Protokolle. Leer = Bot nutzt/erstellt "kummerkasten-logs" in der Kategorie
    },

    hausverbot: { kanal: "1491845148676460676" },        // Hausverbote + Live-Liste

    ausbilder: { kanal: "1575449868179349554" },         // Ausbilder-Zuteilungsliste

    // Diamond-Casino-Kooperation (Zeiten in deutscher Zeit)
    kooperation: {
        name: "Diamond Casino",
        kanal: "1571204101134487572",                    // hier kommt jeden Einsatztag die Anmelde-Nachricht
        rolle: "1482761223497056369",                   // wird markiert (@Mitarbeiter)
        tage: [1, 3, 5, 6],                                  // 1 = Montag, 3 = Mittwoch, 5 = Freitag, 6 = Samstag (Sonntag kein Casino)
        startStunde: 20,
        endeStunde: 23,
        vorlaufMinuten: 30,                                  // Nachricht kommt 30 Min. vor Beginn (19:30)
        bonusProBlock: 10000,                                // pro bestätigter halber Stunde
        bestaetigungMinuten: 10,                             // so lange hat man Zeit, "bin noch da" zu bestätigen
        deckungBisStunde: 22,                                // bis hier muss immer jemand eingetragen sein
        plaetze: [
            { key: "L", name: "Limousine", emoji: "🎩" },
            { key: "T1", name: "Taxi 1", emoji: "🚕" },
            { key: "T2", name: "Taxi 2", emoji: "🚕" }
        ]
    },

    auftragsbuch: { kanal: "1457893080463184084", logKanal: "1577564595982434304" },

    abmeldung: { archivKanal: "1577564898689421403", schonfristTage: 3, langeTage: 14 },   // ab langeTage Tagen: Bestätigung per DM (sonst Kündigung)

    // Stempeluhr-Korrektur (Anträge, CEO-Genehmigung)
    stempelkorrektur: { logKanal: "1584473343824764978", systemLog: "1584472725601132554" },

    // Probezeit nach der Einstellung
    probezeit: { kanal: "1490679596126048457", rolle: "1584195561723273276", tage: 3 },

    // Warteliste: bei voller Belegung landen Bewerbungen hier (Einstellen / Einladen)
    warteliste: { kanal: "1583825570280636467" },


    zusatzRollen: { "Eventmanagement": "1577227237898453033", "Secretary": "1579401393490370650" },   // Zusatzrollen bei /einstellung und /beförderung

    // Freitags-Abschluss: alles vor Montag 01:00 dieser Woche gilt automatisch als bezahlt
    autoBezahlung: { wochentag: 5, stunde: 12, grenze: 250000 },

    // Kapazität: ab "warnab" Mitarbeitern ändert sich der Bewerbungs-Text, Live-Tracker zeigt freie Plätze
    kapazitaet: { max: 40, warnab: 35 },

    events: { kanal: "1581428658067865630" },

    flugschein: { kanal: "1573409985269075998", rolle: "1579401573933645894" },

    leitungsgespraechKanal: "1576879221274320988",

    // Werbung: der Bot postet automatisch Anzeigen (150 Stück)
    werbung: { kanal: "1485302402478379018", intervallStunden: 4, vonStunde: 10, bisStunde: 22 },

    maxStrikes: 3,          // bei diesem Stand: automatische Kündigung
    strikeAblaufTage: 14,   // Strikes laufen ab; so lange zählen auch frühere Verstöße für die Stufe


    // Sanktionskatalog
    // stufen[0] = 1. Verstoß, stufen[1] = 2. Verstoß usw. (innerhalb von strikeAblaufTage).
    // Gibt es mehr Verstöße als Stufen, gilt die letzte Stufe.
    // betrag = Geldstrafe in $, strikes = vorgeschlagene Strikes, kuendigung = löst Kündigung aus
    sanktionen: [

        { key: "abwesend_dienst", emoji: "⏳", name: "Abwesenheit im Dienst (>20 Min.)", stufen: [
            { betrag: 250000, strikes: 0, text: "Geldstrafe" },
            { betrag: 400000, strikes: 0, text: "Geldstrafe" },
            { betrag: 0, strikes: 1, text: "wiederholt/absichtlich" }
        ] },

        { key: "abwesend_vom_dienst", emoji: "⏳", name: "Abwesenheit vom Dienst (keine Abmeldung)", stufen: [
            { betrag: 0, strikes: 0, text: "nach 3 Tagen: Verwarnung (keine Reaktion nach 2 Tagen = Kündigung)" },
            { betrag: 250000, strikes: 0, text: "nach wiederholten 3 Tagen (6 Tage)" },
            { betrag: 0, strikes: 0, text: "nach 7 Tagen", kuendigung: true }
        ] },

        { key: "funk", emoji: "📻", name: "Abwesenheit im Funk / Funkpflicht", stufen: [
            { betrag: 100000, strikes: 0, text: "Geldstrafe" },
            { betrag: 200000, strikes: 0, text: "Geldstrafe" },
            { betrag: 400000, strikes: 1, text: "Geldstrafe + Strike" }
        ] },

        { key: "gps", emoji: "📍", name: "Verletzung der GPS-Pflicht", stufen: [
            { betrag: 100000, strikes: 0, text: "Geldstrafe" }
        ] },

        { key: "paycheck", emoji: "💸", name: "Paycheck Farming", stufen: [
            { betrag: 250000, strikes: 1, text: "Geldstrafe + Strike" },
            { betrag: 750000, strikes: 2, text: "Geldstrafe + 2 Strikes" }
        ] },

        { key: "illegal", emoji: "❗", name: "Illegale Gegenstände / Waffen", stufen: [
            { betrag: 1000000, strikes: 1, text: "schwerer Verstoß" }
        ] },

        { key: "taser", emoji: "⚡", name: "Taser-Missbrauch", stufen: [
            { betrag: 500000, strikes: 0, text: "Geldstrafe" },
            { betrag: 1000000, strikes: 1, text: "schwer/wiederholt" },
            { betrag: 0, strikes: 2, text: "besonders schwer: bis zu 2 Strikes oder Kündigung" }
        ] },

        { key: "kleidung", emoji: "👕", name: "Dienstkleidung", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 100000, strikes: 0, text: "Geldstrafe" },
            { betrag: 250000, strikes: 0, text: "Geldstrafe" }
        ] },

        { key: "diebstahl", emoji: "🔒", name: "Diebstahl / Unterschlagung", stufen: [
            { betrag: 1000000, strikes: 1, text: "je nach Umfang bis 1 Mio." },
            { betrag: 1000000, strikes: 2, text: "schwerer Verstoß" }
        ] },

        { key: "verhalten", emoji: "🗣️", name: "Verhalten ggü. Kunden/Mitarbeitern", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 500000, strikes: 1, text: "Geldstrafe + Strike" },
            { betrag: 0, strikes: 0, text: "Kündigung", kuendigung: true }
        ] },

        { key: "intern", emoji: "🤫", name: "Interne Informationen weitergegeben", stufen: [
            { betrag: 0, strikes: 0, text: "leicht: Verwarnung/Geldstrafe" },
            { betrag: 1000000, strikes: 1, text: "schwerer Verstoß" },
            { betrag: 0, strikes: 2, text: "besonders schwer" }
        ] },

        { key: "eigentum", emoji: "🚗", name: "Missbrauch von Firmeneigentum", stufen: [
            { betrag: 250000, strikes: 0, text: "Geldstrafe" },
            { betrag: 750000, strikes: 0, text: "Geldstrafe" },
            { betrag: 0, strikes: 1, text: "schwer/wiederholt" }
        ] },

        { key: "stehen_lassen", emoji: "🚗", name: "Firmenwagen stehen lassen", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 100000, strikes: 0, text: "Geldstrafe" },
            { betrag: 600000, strikes: 1, text: "Geldstrafe + Strike" }
        ] },

        { key: "offen_lassen", emoji: "🚗", name: "Firmenfahrzeug offen lassen", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 300000, strikes: 0, text: "Geldstrafe" },
            { betrag: 0, strikes: 1, text: "schwer/wiederholt" }
        ] },

        { key: "tuev", emoji: "🚗", name: "TÜV nicht beachtet", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 250000, strikes: 0, text: "Geldstrafe" },
            { betrag: 500000, strikes: 0, text: "Geldstrafe" }
        ] },

        { key: "ausstempeln", emoji: "⏹️", name: "Dienst verlassen ohne Auszustempeln", stufen: [
            { betrag: 0, strikes: 0, text: "Hinweis/Verwarnung" },
            { betrag: 100000, strikes: 0, text: "wiederholt, 100.000-250.000 $" },
            { betrag: 250000, strikes: 0, text: "wiederholt" }
        ] },

        { key: "anweisung", emoji: "📣", name: "Missachtung von Anweisungen", stufen: [
            { betrag: 0, strikes: 0, text: "Verwarnung" },
            { betrag: 250000, strikes: 0, text: "Geldstrafe" },
            { betrag: 0, strikes: 1, text: "wiederholte/schwere Arbeitsverweigerung" }
        ] }

    ]

};


// Leitungsebene-IDs automatisch aus den Rängen oben ableiten
module.exports.leitungsebene = module.exports.leitungsebeneRaenge.map(name => module.exports.rollen[name]);
