const { SlashCommandBuilder } = require("discord.js");
const config = require("./config.js");

const rangAuswahl = [
    { name: "Praktikant", value: "Praktikant" },
    { name: "Azubi", value: "Azubi" },
    { name: "Diplomfahrer", value: "Diplomfahrer" },
    { name: "Taxi Fahrer", value: "Taxi Fahrer" },
    { name: "Diamond Fahrer", value: "Diamond Fahrer" },
    { name: "Senior Fahrer", value: "Senior Fahrer" },
    { name: "Elite Fahrer", value: "Elite Fahrer" },
    { name: "Ausbilder", value: "Ausbilder" },
    { name: "Ausbildungsleitung", value: "Ausbildungsleitung" },
    { name: "Personalleitung", value: "Personalleitung" },
    { name: "Geschäftsleitung", value: "Geschäftsleitung" },
    { name: "CEO", value: "CEO" }
];


const lobAuswahl = [
    { name: "Sehr gute Arbeit geleistet", value: "Sehr gute Arbeit geleistet" },
    { name: "In letzter Zeit sehr gute Entwicklung gezeigt", value: "In letzter Zeit sehr gute Entwicklung gezeigt" },
    { name: "Besonderes Engagement im Team gezeigt", value: "Besonderes Engagement im Team gezeigt" },
    { name: "Für die neue Aufgabe bereit", value: "Für die neue Aufgabe bereit" }
];


// gemeinsame Optionen für /event öffnen und /eventtest
function eventOptionen(b) {
    return b
        .addStringOption(o => o.setName("name").setDescription("Name des Events, z. B. Autoverlosung").setRequired(true))
        .addNumberOption(o => o.setName("preis").setDescription("Preis pro Los in $").setRequired(true).setMinValue(1))
        .addIntegerOption(o => o.setName("provision").setDescription("Provision der Mitarbeiter in % (darf der Verkäufer behalten)").setRequired(true).setMinValue(0).setMaxValue(100))
        .addStringOption(o => o.setName("ende").setDescription("Ende: TT.MM.JJJJ oder TT.MM.JJJJ HH:MM").setRequired(true))
        .addNumberOption(o => o.setName("paket_3").setDescription("Preis für das 3er-Paket").setRequired(false).setMinValue(0))
        .addNumberOption(o => o.setName("paket_10").setDescription("Preis für das 10er-Paket").setRequired(false).setMinValue(0))
        .addNumberOption(o => o.setName("paket_20").setDescription("Preis für das 20er-Paket").setRequired(false).setMinValue(0))
        .addNumberOption(o => o.setName("paket_ueber20").setDescription("Preis pro Los bei mehr als 20 Losen").setRequired(false).setMinValue(0))
        .addStringOption(o => o.setName("beschreibung").setDescription("Beschreibung / Preis des Events (optional)").setRequired(false));
}


module.exports = [

    new SlashCommandBuilder()
        .setName("einstellung")
        .setDescription("Stellt einen neuen Mitarbeiter ein")
        .addUserOption(option =>
            option.setName("mitarbeiter").setDescription("Mitarbeiter auswählen").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("rang").setDescription("Start Rang").setRequired(true).addChoices(...rangAuswahl)
        )
        .addStringOption(option =>
            option.setName("grund").setDescription("Grund der Einstellung").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("zusatzrolle").setDescription("Zusätzliche Rolle (z. B. Eventmanagement)").setRequired(false)
                .addChoices(...Object.keys(require("./config.js").zusatzRollen).map(n => ({ name: n, value: n })))
        ),


    new SlashCommandBuilder()
        .setName("beförderung")
        .setDescription("Befördert einen Mitarbeiter")
        .addUserOption(option =>
            option.setName("mitarbeiter").setDescription("Mitarbeiter auswählen").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("rang").setDescription("Neuer Rang").setRequired(true).addChoices(...rangAuswahl)
        )
        .addStringOption(option =>
            option.setName("nachricht").setDescription("Eigene Nachricht der Leitung").setRequired(false)
        )
        .addStringOption(option =>
            option.setName("lob").setDescription("Automatische Nachricht auswählen").setRequired(false).addChoices(...lobAuswahl)
        )
        .addStringOption(option =>
            option.setName("zusatzrolle").setDescription("Zusätzliche Rolle (z. B. Eventmanagement)").setRequired(false)
                .addChoices(...Object.keys(require("./config.js").zusatzRollen).map(n => ({ name: n, value: n })))
        ),


    new SlashCommandBuilder()
        .setName("degradierung")
        .setDescription("Degradiert einen Mitarbeiter")
        .addUserOption(option =>
            option.setName("mitarbeiter").setDescription("Mitarbeiter auswählen").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("rang").setDescription("Neuer Rang").setRequired(true).addChoices(...rangAuswahl)
        )
        .addStringOption(option =>
            option.setName("grund").setDescription("Grund der Degradierung").setRequired(true)
        ),


    new SlashCommandBuilder()
        .setName("kündigung")
        .setDescription("Kündigt einen Mitarbeiter")
        .addUserOption(option =>
            option.setName("mitarbeiter").setDescription("Mitarbeiter auswählen").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("grund").setDescription("Grund der Kündigung").setRequired(true)
        ),


    new SlashCommandBuilder()
        .setName("teamliste")
        .setDescription("Aktualisiert die Teamliste im Team-Update-Kanal manuell"),


    new SlashCommandBuilder()
        .setName("bewerbungsphase")
        .setDescription("Setzt den Live-Status der Bewerbungsphase")
        .addStringOption(option =>
            option
                .setName("status")
                .setDescription("Offen oder geschlossen")
                .setRequired(true)
                .addChoices(
                    { name: "Offen", value: "offen" },
                    { name: "Geschlossen", value: "geschlossen" }
                )
        )
        .addStringOption(option =>
            option
                .setName("wiederoeffnung")
                .setDescription("Datum der Wiedereröffnung TT.MM.JJJJ (nur bei 'Geschlossen', zeigt Live-Countdown)")
                .setRequired(false)
        )
        .addStringOption(option =>
            option
                .setName("naechste_schliessung")
                .setDescription("Datum, wann wieder geschlossen wird TT.MM.JJJJ (nur bei 'Offen', zeigt Live-Countdown)")
                .setRequired(false)
        )
        .addStringOption(option =>
            option
                .setName("nachricht")
                .setDescription("Eigene Ankündigungs-Nachricht (nur bei 'Offen')")
                .setRequired(false)
        ),


    new SlashCommandBuilder()
        .setName("geburtstag")
        .setDescription("Speichert deinen Geburtstag für die automatische Glückwunsch-Erinnerung")
        .addStringOption(option =>
            option.setName("datum").setDescription("Geburtstag im Format TT.MM, z. B. 24.12").setRequired(true)
        )
        .addUserOption(option =>
            option.setName("person").setDescription("Für wen? (leer lassen = für dich selbst)").setRequired(false)
        ),


    new SlashCommandBuilder()
        .setName("ankündigung")
        .setDescription("Postet eine Ankündigung im Ankündigungs-Kanal (pingt alle Bürger)")
        .addStringOption(option =>
            option.setName("text").setDescription("Der Text der Ankündigung").setRequired(true)
        ),


    new SlashCommandBuilder()
        .setName("teambesprechung")
        .setDescription("Kündigt eine Teambesprechung an (pingt alle Bürger + DM an Mitarbeiter)")
        .addStringOption(option =>
            option.setName("datum").setDescription("Datum der Besprechung, z. B. 30.07.2026").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("ort").setDescription("Ort / Kanal der Besprechung").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("uhrzeit").setDescription("Uhrzeit, z. B. 18:00").setRequired(false)
        )
        .addStringOption(option =>
            option.setName("info").setDescription("Zusätzliche Informationen").setRequired(false)
        ),


    new SlashCommandBuilder()
        .setName("abmeldung")
        .setDescription("Meldest dich für einen Zeitraum ab (erscheint live in der Abmeldeliste)")
        .addStringOption(option =>
            option.setName("von").setDescription("Ab wann, Format TT.MM.JJJJ").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("bis").setDescription("Bis wann, Format TT.MM.JJJJ").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("grund").setDescription("Grund der Abmeldung").setRequired(true)
        ),


    new SlashCommandBuilder()
        .setName("gespräch")
        .setDescription("Trägt ein Bewerbungsgespräch ein und informiert beide Seiten per DM")
        .addStringOption(option =>
            option.setName("datum").setDescription("Datum, Format TT.MM.JJJJ").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("uhrzeit").setDescription("Uhrzeit, Format HH:MM").setRequired(true)
        )
        .addStringOption(option =>
            option.setName("ort").setDescription("Ort des Gesprächs").setRequired(true)
        )
        .addUserOption(option =>
            option.setName("bewerber").setDescription("Der Bewerber (im Bewerbungs-Ticket nicht nötig)").setRequired(false)
        ),


    new SlashCommandBuilder()
        .setName("sanktion")
        .setDescription("Sanktionen & Strikes verwalten")
        .addSubcommand(sub =>
            sub
                .setName("ausstellen")
                .setDescription("Stellt eine Sanktion aus (mehrere Verstöße, Strikes, eigene Sanktion möglich)")
                .addUserOption(option =>
                    option.setName("mitarbeiter").setDescription("Betroffener Mitarbeiter").setRequired(true)
                )
                .addStringOption(option =>
                    option.setName("frist").setDescription("Zahlungsfrist TT.MM.JJJJ (leer = 7 Tage)").setRequired(false)
                )
        )
        .addSubcommand(sub =>
            sub
                .setName("bezahlt")
                .setDescription("Markiert offene Sanktionen eines Mitarbeiters als bezahlt")
                .addUserOption(option =>
                    option.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true)
                )
        )
        .addSubcommand(sub =>
            sub
                .setName("strikes")
                .setDescription("Zeigt die aktiven Strikes eines Mitarbeiters")
                .addUserOption(option =>
                    option.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true)
                )
        ),


    new SlashCommandBuilder()
        .setName("fahrtenbuch")
        .setDescription("Fahrtenbuch verwalten (nur Leitungsebene)")
        .addSubcommand(sub =>
            sub
                .setName("senden")
                .setDescription("Sendet das Fahrtenbuch-Panel mit den Buttons in den Fahrtenbuch-Kanal")
        ),


    new SlashCommandBuilder()
        .setName("ticket")
        .setDescription("Sendet das Ticket-Panel in diesen Kanal (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("senden").setDescription("Ticket-Panel mit Auswahlmenü senden")),


    new SlashCommandBuilder()
        .setName("bewerbung")
        .setDescription("Sendet das Bewerbungs-Panel in diesen Kanal (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("senden").setDescription("Bewerbungs-Panel mit Button senden")),


    new SlashCommandBuilder()
        .setName("personalakte")
        .setDescription("Einmaliger Akten-Start: legt Akten für alle Mitarbeiter an (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("start").setDescription("Liest den Server aus und erstellt alle Personalakten")),


    new SlashCommandBuilder()
        .setName("eintrag")
        .setDescription("Personalakte: Einträge der Leitung (nur Leitungsebene)")
        .addSubcommand(sub => sub
            .setName("hinzufuegen").setDescription("Schreibt einen Eintrag in die Personalakte")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true))
            .addStringOption(o => o.setName("text").setDescription("Was soll eingetragen werden? (z. B. Verwarnung)").setRequired(true).setMaxLength(3500)))
        .addSubcommand(sub => sub
            .setName("bearbeiten").setDescription("Einen Eintrag ändern (nur eigene; CEO/Geschäftsleitung alle)")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true)))
        .addSubcommand(sub => sub
            .setName("loeschen").setDescription("Einen Eintrag löschen (bleibt als Vermerk stehen)")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true))),


    new SlashCommandBuilder()
        .setName("hausverbot")
        .setDescription("Hausverbot ausstellen")
        .addStringOption(o => o.setName("name").setDescription("Name der Person").setRequired(true).setMaxLength(100))
        .addStringOption(o => o.setName("dauer").setDescription("Wie lange?").setRequired(true).addChoices(
            { name: "24 Stunden", value: "24h" },
            { name: "48 Stunden", value: "48h" },
            { name: "1 Woche", value: "woche" },
            { name: "1 Monat", value: "monat" },
            { name: "Lebenslang", value: "lebenslang" }))
        .addStringOption(o => o.setName("grund").setDescription("Warum?").setRequired(true).setMaxLength(1000))
        .addStringOption(o => o.setName("infos").setDescription("Weitere Infos (Geburtsdatum, Aussehen, ...)").setRequired(false).setMaxLength(1000))
        .addAttachmentOption(o => o.setName("bild").setDescription("Ausweis, Führerschein, Foto, ...").setRequired(false))
        .addBooleanOption(o => o.setName("bewerbungssperre").setDescription("Zusätzlich für Bewerbungen sperren?").setRequired(false))
        .addUserOption(o => o.setName("discord").setDescription("Discord-Account der Person (damit die Bewerbungssperre greift)").setRequired(false)),


    new SlashCommandBuilder()
        .setName("hausverbotsliste")
        .setDescription("Zeigt alle aktuellen Hausverbote mit Restzeit"),


    new SlashCommandBuilder()
        .setName("ausbilder")
        .setDescription("Ausbilder verwalten (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("eintragen").setDescription("Ausbilder / Ausbildungsleitung in die Liste eintragen")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Ausbilder").setRequired(true)))
        .addSubcommand(sub => sub.setName("entfernen").setDescription("Ausbilder aus der Liste entfernen")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Ausbilder").setRequired(true)))
        .addSubcommand(sub => sub.setName("zuteilen").setDescription("Einen Schüler einem Ausbilder zuteilen (oder neu zuteilen)")
            .addUserOption(o => o.setName("mitarbeiter").setDescription("Schüler").setRequired(true))
            .addUserOption(o => o.setName("ausbilder").setDescription("Ausbilder / Ausbildungsleitung").setRequired(true))
            .addStringOption(o => o.setName("grund").setDescription("Grund (optional)").setRequired(false).setMaxLength(500)))
        .addSubcommand(sub => sub.setName("liste").setDescription("Ausbilder-Liste in den Zuteilungs-Kanal senden")),


    new SlashCommandBuilder()
        .setName("freigeben")
        .setDescription("Schickt dem Mitarbeiter seine komplette Personalakte per DM (nur Leitungsebene)")
        .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true)),


    new SlashCommandBuilder()
        .setName("self-info")
        .setDescription("Deine persönliche Übersicht: Stunden, Fahrten, Einnahmen, Strikes, Sanktionen"),


    new SlashCommandBuilder()
        .setName("auszahlung")
        .setDescription("Wochen-Auszahlung bestätigen (nur Leitungsebene)")
        .addSubcommand(sub =>
            sub
                .setName("bezahlt")
                .setDescription("Auszahlungen als bezahlt markieren: alles auf einmal oder einzeln")
                .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true))
                .addStringOption(o => o
                    .setName("art")
                    .setDescription("Was wurde bezahlt?")
                    .setRequired(true)
                    .addChoices(
                        { name: "Alles (Fahrten + Stunden + Nachtschicht + Casino)", value: "alles" },
                        { name: "Nur Fahrtenbuch (Fahrten-Bonus)", value: "fahrten" },
                        { name: "Stunden-Sonderzahlung", value: "stunden" },
                        { name: "Nachtschicht / Nachtzuschlag", value: "nacht" },
                        { name: "Diamond Casino", value: "casino" }
                    ))
                .addStringOption(o => o
                    .setName("modus")
                    .setDescription("Nur bei Fahrtenbuch: alle Fahrten oder einzeln auswählen (Standard: alle)")
                    .setRequired(false)
                    .addChoices(
                        { name: "Alle Fahrten bezahlt", value: "alles" },
                        { name: "Fahrten einzeln auswählen", value: "auswahl" }
                    ))
        ),


    new SlashCommandBuilder()
        .setName("kummerkasten")
        .setDescription("Kummerkasten (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("senden").setDescription("Kummerkasten-Panel mit Button in diesen Kanal senden")),


    new SlashCommandBuilder()
        .setName("leitungsgespräch")
        .setDescription("Gespräch für die Leitungsebene ansetzen (nur Leitungsebene)")
        .addStringOption(o => o.setName("datum").setDescription("Datum, z. B. 05.12.").setRequired(true))
        .addStringOption(o => o.setName("uhrzeit").setDescription("Uhrzeit, z. B. 20:00").setRequired(true))
        .addStringOption(o => o.setName("thema").setDescription("Worum geht es?").setRequired(false).setMaxLength(1000))
        .addStringOption(o => o.setName("ort").setDescription("Wo? (Standard: Zentrale)").setRequired(false)),


    new SlashCommandBuilder()
        .setName("auftrag")
        .setDescription("Neuen Auftrag / eine Reservierung ins Auftragsbuch eintragen")
        .addStringOption(o => o.setName("titel").setDescription("z. B. Hochzeit am Dienstag den 01.12.2026!").setRequired(true).setMaxLength(200))
        .addStringOption(o => o.setName("ansprechpartner").setDescription("Name des Ansprechpartners").setRequired(true).setMaxLength(100))
        .addStringOption(o => o.setName("telefon").setDescription("Telefonnummer").setRequired(true).setMaxLength(50))
        .addStringOption(o => o.setName("uhrzeit").setDescription("z. B. 21 Uhr").setRequired(true).setMaxLength(100))
        .addStringOption(o => o.setName("ort").setDescription("z. B. 1014 Braut abholen").setRequired(true).setMaxLength(200))
        .addStringOption(o => o.setName("fahrzeuge").setDescription("z. B. 1 mal Stretch Limo in Weiß").setRequired(true).setMaxLength(200))
        .addStringOption(o => o.setName("preis").setDescription("Gesamtpreis, z. B. 500.000$").setRequired(true).setMaxLength(100))
        .addStringOption(o => o.setName("art").setDescription("Art des Auftrags (Standard: Reservierung)").setRequired(false)
            .addChoices({ name: "Reservierung", value: "Reservierung" }, { name: "Auftrag", value: "Auftrag" }, { name: "Event", value: "Event" }))
        .addStringOption(o => o.setName("info").setDescription("Zusätzliche Infos (optional)").setRequired(false).setMaxLength(500)),


    new SlashCommandBuilder()
        .setName("werbung")
        .setDescription("Werbung (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("senden").setDescription("Sofort eine zufällige Anzeige in den Werbe-Kanal posten")),


    new SlashCommandBuilder()
        .setName("casino")
        .setDescription("Diamond Casino")
        .addSubcommand(sub => sub.setName("zu").setDescription("Casino schließt früher – bezahlt wird nur bis dahin")
            .addStringOption(o => o.setName("uhrzeit").setDescription("Schließzeit, z. B. 21:00 (Standard: jetzt)").setRequired(false))),


    new SlashCommandBuilder()
        .setName("flugschein")
        .setDescription("Flugschein eintragen (nur Ausbilder und Leitungsebene)")
        .addUserOption(o => o.setName("mitarbeiter").setDescription("Mitarbeiter").setRequired(true))
        .addStringOption(o => o.setName("status").setDescription("Hat die Person den Flugschein?").setRequired(true)
            .addChoices({ name: "✅ Ja", value: "ja" }, { name: "❌ Nein", value: "nein" })),


    new SlashCommandBuilder()
        .setName("statistik")
        .setDescription("Monatsstatistik + Fahrer des Monats posten (nur Leitungsebene)")
        .addStringOption(o => o.setName("zeitraum").setDescription("Welcher Zeitraum?").addChoices(
            { name: "Letzter Monat", value: "letzter" },
            { name: "Laufender Monat", value: "laufend" })),


    new SlashCommandBuilder()
        .setName("antibot")
        .setDescription("Anti-Bot-Kanal (nur Leitungsebene)")
        .addSubcommand(sub => sub.setName("senden").setDescription("Warn-Nachricht in den Anti-Bot-Kanal senden")),


    new SlashCommandBuilder()
        .setName("event")
        .setDescription("Events / Losverkauf (Leitungsebene und Eventmanagement)")
        .addSubcommand(sub => eventOptionen(sub.setName("öffnen").setDescription("Ein neues Event eröffnen und alle Mitarbeiter benachrichtigen")))
        .addSubcommand(sub => sub.setName("zu").setDescription("Das laufende Event vorzeitig schließen"))
        .addSubcommand(sub => sub.setName("verlängern").setDescription("Das Ende des laufenden Events ändern")
            .addStringOption(o => o.setName("ende").setDescription("Neues Ende: TT.MM.JJJJ HH:MM").setRequired(true))),


    // einmaliger Testlauf: nur der Aussteller bekommt DMs; danach wird der Befehl automatisch entfernt
    eventOptionen(new SlashCommandBuilder()
        .setName("eventtest")
        .setDescription("EINMALIGER TEST: Event eröffnen ohne Mitarbeiter zu benachrichtigen (Befehl verschwindet danach)")),


    new SlashCommandBuilder()
        .setName("lose")
        .setDescription("Lose verkaufen (Mitarbeiter, nur wenn ein Event läuft)")
        .addAttachmentOption(o => o.setName("ausweis").setDescription("Foto vom Ausweis des Käufers (von Vorteil, sonst Name + Telefon)").setRequired(false))
];
