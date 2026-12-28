// Alle Zeiten (Lotto, Zitat, Stempeluhr, Fahrtenbuch ...) in deutscher Zeit, egal wo der Server steht
process.env.TZ = "Europe/Berlin";

const { 
    Client, 
    GatewayIntentBits, 
    Partials,
    REST, 
    Routes 
} = require("discord.js");

require("dotenv").config();

const config = require("./config.js");
const commands = require("./commands.js");
const handleEvents = require("./events.js");
const http = require("http");


const client = new Client({

    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages      // Kummerkasten-Chat per DM
    ],

    partials: [Partials.Channel]

});


const rest = new REST({ version: "10" })
    .setToken(process.env.TOKEN);



// "/personalakte" ist ein einmaliger Befehl: nach dem Akten-Start wird er nicht mehr registriert
async function befehleFuerServer() {

    let gestartet = false;

    try {
        const guild = client.guilds.cache.get(config.serverId);
        gestartet = guild ? await require("./akten.js").istGestartet(guild) : false;
    } catch (error) {
        console.error("Akten-Status konnte nicht geprüft werden:", error.message);
    }

    let testErledigt = false;
    try {
        const g = client.guilds.cache.get(config.serverId);
        testErledigt = g && handleEvents.eventTestErledigt ? await handleEvents.eventTestErledigt(g) : false;
    } catch (error) { /* egal */ }

    return commands.filter(c => !(gestartet && c.name === "personalakte") && !(testErledigt && c.name === "eventtest"));
}


// Fehler dürfen den Bot nie beenden
process.on("unhandledRejection", error => console.error("Unbehandelter Fehler:", error && error.message ? error.message : error));
process.on("uncaughtException", error => console.error("Unerwarteter Fehler:", error && error.message ? error.message : error));

client.on("error", error => console.error("Discord-Client-Fehler:", error.message));


client.once("ready", async () => {

    console.log(`Bot online als ${client.user.tag}`);

    // Performance: guild.members.fetch() ohne Argumente wird oft aufgerufen (Teamliste, Berichte ...).
    // Die Mitglieder-Liste hält sich über den Gateway selbst aktuell, deshalb höchstens alle 10 Minuten wirklich laden.
    try {
        const pg = client.guilds.cache.get(config.serverId);
        if (pg) {
            const original = pg.members.fetch.bind(pg.members);
            let zuletzt = 0;
            pg.members.fetch = (opts) => {
                if (opts === undefined) {
                    if (Date.now() - zuletzt < 10 * 60 * 1000 && pg.members.cache.size > 0) return Promise.resolve(pg.members.cache);
                    zuletzt = Date.now();
                }
                return original(opts);
            };
        }
    } catch (error) {
        console.error("Mitglieder-Cache-Patch fehlgeschlagen:", error.message);
    }

    // Mitgliederliste laden, damit beim Austritt die Rollen bekannt sind
    try {
        const g = client.guilds.cache.get(config.serverId);
        if (g) await g.members.fetch();
    } catch (error) {
        console.error("Mitglieder konnten nicht geladen werden:", error.message);
    }


    try {

        await rest.put(
            Routes.applicationCommands(client.user.id),
            { body: [] }
        );

        await rest.put(
            Routes.applicationGuildCommands(
                client.user.id,
                config.serverId
            ),
            { body: await befehleFuerServer() }
        );

        console.log("Slash-Befehle wurden registriert (alte globale Duplikate entfernt)!");

    } catch (error) {
        console.error(error);
    }


    // Fahrtenbuch aus dem Logs-Kanal in den Speicher laden
    try {
        const fahrtenGuild = client.guilds.cache.get(config.serverId);
        if (fahrtenGuild && handleEvents.ladeFahrtenbuch) {
            handleEvents.ladeFahrtenbuch(fahrtenGuild).catch(error => {
                console.error("Fahrtenbuch konnte nicht geladen werden:", error.message);
            });
        }
    } catch (error) {
        console.error("Fahrtenbuch-Start fehlgeschlagen:", error.message);
    }


    // Geburtstags-Check: einmal beim Start, danach alle 12 Stunden
    const geburtstagsCheck = async () => {
        const guild = client.guilds.cache.get(config.serverId);
        if (guild && handleEvents.pruefeGeburtstage) {
            await handleEvents.pruefeGeburtstage(guild);
        }
    };

    geburtstagsCheck();
    setInterval(geburtstagsCheck, 12 * 60 * 60 * 1000);


    // Alle 15 Minuten: Tages-Zitat (9 Uhr), Sanktions-Erinnerungen, Wochen-Auswertungen,
    // Abmeldeliste bereinigen. Interne Marker verhindern Doppel-Ausführung.
    let periodischLaeuft = false;

    const periodischerCheck = async () => {

        if (periodischLaeuft) return;
        periodischLaeuft = true;
        try { await periodischerCheckInnen(); } finally { periodischLaeuft = false; }
    };

    const periodischerCheckInnen = async () => {

        const guild = client.guilds.cache.get(config.serverId);
        if (!guild) return;

        const jetzt = new Date();
        const wochentag = jetzt.getDay(); // 0 = Sonntag, 3 = Mittwoch
        const stunde = jetzt.getHours();

        try {
            if (handleEvents.bereinigeAbmeldungen) {
                await handleEvents.bereinigeAbmeldungen(guild);
            }
        } catch (error) {
            console.error("Abmeldeliste-Check fehlgeschlagen:", error.message);
        }

        try {
            if (handleEvents.aktualisiereAbmeldearchiv) await handleEvents.aktualisiereAbmeldearchiv(guild);
        } catch (error) {
            console.error("Abmelde-Archiv-Update fehlgeschlagen:", error.message);
        }

        try {
            if (handleEvents.werbungCheck) await handleEvents.werbungCheck(guild);
        } catch (error) {
            console.error("Werbung-Check fehlgeschlagen:", error.message);
        }

        try {
            if (handleEvents.aktualisiereHausverbote) await handleEvents.aktualisiereHausverbote(guild);
        } catch (error) {
            console.error("Hausverbotsliste fehlgeschlagen:", error.message);
        }

        try {
            // Samstag 20 Uhr: Beförderungs-Abfrage an Ausbilder / Ausbildungsleitung
            if (wochentag === 6 && stunde === 20 && handleEvents.ausbilderWochenAbfrage) {
                await handleEvents.ausbilderWochenAbfrage(guild);
            }
        } catch (error) {
            console.error("Ausbilder-Wochenabfrage fehlgeschlagen:", error.message);
        }

        try {
            if (handleEvents.sendeSanktionsErinnerungen) {
                await handleEvents.sendeSanktionsErinnerungen(guild);
            }
        } catch (error) {
            console.error("Sanktions-Erinnerung fehlgeschlagen:", error.message);
        }

        try {
            if (stunde === 9 && handleEvents.posteTagesZitat) {
                await handleEvents.posteTagesZitat(guild);
            }
        } catch (error) {
            console.error("Zitat-Check fehlgeschlagen:", error.message);
        }

        try {
            // täglich 18 Uhr: Nachtschicht-Auswertung
            if (stunde === 18 && handleEvents.posteNachtstunden) {
                await handleEvents.posteNachtstunden(guild);
            }

            // Freitags-Abschluss (automatische Bezahlung) + Flugschein-Liste stündlich
            // läuft im Hintergrund, damit der Bot nicht blockiert
            if (handleEvents.freitagsAbschluss) handleEvents.freitagsAbschluss(guild).catch(e => console.error("Freitags-Abschluss:", e.message));
            if (jetzt.getMinutes() < 15 && handleEvents.aktualisiereFlugscheine) handleEvents.aktualisiereFlugscheine(guild).catch(() => {});

            // am 1. des Monats ab 12 Uhr: Fahrer des Monats + Statistik für den Vormonat
            if (jetzt.getDate() === 1 && stunde >= 12 && handleEvents.posteMonatsauswertung) {
                await handleEvents.posteMonatsauswertung(guild);
            }

            // nur sonntags 20 Uhr: Fahrer der Woche + Wochenbericht
            if (wochentag === 0 && stunde === 20) {
                if (handleEvents.posteFahrerDerWoche) await handleEvents.posteFahrerDerWoche(guild);
                if (handleEvents.posteWochenbericht) await handleEvents.posteWochenbericht(guild);
            }
        } catch (error) {
            console.error("Stempeluhr-Check fehlgeschlagen:", error.message);
        }

    };

    periodischerCheck();
    setInterval(periodischerCheck, 15 * 60 * 1000);

    // Ticket-Panels (Live-Tracker freie Plätze): einmal beim Start suchen, dann alle 3 Stunden auffrischen
    const kapazitaetCheck = () => {
        const g = client.guilds.cache.get(config.serverId);
        if (g && handleEvents.kapazitaetScan) handleEvents.kapazitaetScan(g).catch(() => {});
    };
    setTimeout(kapazitaetCheck, 20 * 1000);
    setInterval(kapazitaetCheck, 3 * 60 * 60 * 1000);


    // Sonntag 15:00 Uhr (deutsche Zeit): komplette Wochen-Auszahlung (Stunden-Sonderzahlung,
    // Fahrtenbuch-Bonus, Nachtschicht). Wird jede Minute geprüft, damit sie pünktlich um 15 Uhr kommt.
    let auszahlungTag = null;
    let auszahlungErledigt = false;
    let auszahlungVersuche = 0;
    let auszahlungLaeuft = false;

    const auszahlungCheck = async () => {

        const jetzt = new Date();
        if (jetzt.getDay() !== 0 || jetzt.getHours() !== 15) return;

        const guild = client.guilds.cache.get(config.serverId);
        if (!guild || !handleEvents.posteAuszahlung) return;

        const heute = jetzt.toDateString();

        if (auszahlungTag !== heute) {
            auszahlungTag = heute;
            auszahlungErledigt = false;
            auszahlungVersuche = 0;
        }

        if (auszahlungErledigt || auszahlungLaeuft || auszahlungVersuche >= 5) return;

        auszahlungLaeuft = true;
        auszahlungVersuche++;

        try {
            auszahlungErledigt = await handleEvents.posteAuszahlung(guild);
        } catch (error) {
            console.error("Auszahlungs-Check fehlgeschlagen:", error.message);
        } finally {
            auszahlungLaeuft = false;
        }
    };

    auszahlungCheck();
    setInterval(auszahlungCheck, 60 * 1000);

    // Event-Laufzeit: jede Minute prüfen, ob ein Event automatisch enden soll
    setInterval(() => {
        const g = client.guilds.cache.get(config.serverId);
        if (g && handleEvents.eventTick) handleEvents.eventTick(g);
    }, 60 * 1000);


    // Jede Minute: Erinnerungen für Bewerbungsgespräche (20 Min vorher)
    const gespraechsCheck = async () => {
        const guild = client.guilds.cache.get(config.serverId);
        if (guild && handleEvents.pruefeGespraechsErinnerungen) {
            await handleEvents.pruefeGespraechsErinnerungen(guild);
        }
    };

    gespraechsCheck();
    setInterval(gespraechsCheck, 60 * 1000);

    // Lager: heutige Logs einlesen (damit die Tageszähler stimmen)
    setTimeout(() => {
        const g = client.guilds.cache.get(config.serverId);
        if (g) require("./lager.js").starte(g);
    }, 20 * 1000);

    // Probezeit: jede Minute (Timer, Ablauf, Rolle entfernen, DM)
    const probezeitCheck = async () => {
        const guild = client.guilds.cache.get(config.serverId);
        if (guild) await require("./probezeit.js").tick(guild).catch(e => console.error("Probezeit-Check:", e.message));
    };
    setTimeout(probezeitCheck, 15 * 1000);
    setInterval(probezeitCheck, 60 * 1000);

    // Abmelde-Timer in den Akten: alle 5 Minuten
    const abmeldeTimer = async () => {
        const guild = client.guilds.cache.get(config.serverId);
        if (guild && handleEvents.abmeldeTimerTick) await handleEvents.abmeldeTimerTick(guild);
    };
    setTimeout(abmeldeTimer, 30 * 1000);
    setInterval(abmeldeTimer, 5 * 60 * 1000);

});



// Render Verbindung offen halten
http.createServer((req, res) => {

    res.write("Diamond Taxi Bot läuft!");

    res.end();

}).listen(process.env.PORT || 3000);


// Selbst-Ping alle 10 Minuten, damit Render den kostenlosen Web Service
// nicht wegen Inaktivität abschaltet.
if (process.env.RENDER_EXTERNAL_URL) {

    setInterval(() => {

        fetch(process.env.RENDER_EXTERNAL_URL).catch(() => {});

    }, 10 * 60 * 1000);

}



// Mitarbeiter verlässt den Server -> automatische Kündigung, Leitung wird informiert; offene Tickets werden gelöscht
client.on("guildMemberRemove", async member => {
    try {
        if (handleEvents.mitarbeiterVerlassen) await handleEvents.mitarbeiterVerlassen(member);
    } catch (e) {
        console.error("Austritt fehlgeschlagen:", e);
    }
});


client.on(
    "interactionCreate",
    handleEvents
);


// Anti-Bot-Kanal + Ausweis-Bilder in Bewerbungs-Tickets
client.on("messageCreate", async (message) => {

    try {
        await require("./lager.js").handleNachricht(message);
    } catch (error) {
        console.error("Lager-Überwachung fehlgeschlagen:", error.message);
    }

    try {
        await handleEvents.handleNachricht(message);
    } catch (error) {
        console.error("Nachrichten-Handler fehlgeschlagen:", error.message);
    }

});



client.login(process.env.TOKEN);
