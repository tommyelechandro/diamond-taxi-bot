// Erzeugt deterministisch 850 weitere Anzeigen (Nummern 151-1000) aus Bausteinen.
// Die Reihenfolge ist fest, damit Anzeigen-Nummern stabil bleiben. Kategorien: bewerbung, allgemein, auftrag, event, kooperation
function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SETS = {
    bewerbung: {
        anzahl: 250,
        titel: ["🚕 Fahrer gesucht!", "💎 Werde Teil des Teams", "📝 Jetzt bewerben!", "🌟 Dein Traumjob", "🚖 Starte bei uns durch", "💼 Jobs bei Diamond Taxi", "🔥 Wir stellen ein!", "🤝 Verstärkung gesucht", "✨ Dein Start bei uns", "🗣️ Mündlich bewerben", "💸 Fair verdienen", "🚀 Karriere im Taxi"],
        a: ["Diamond Taxi sucht neue Fahrer", "Wir erweitern unser Team", "Du fährst gern und bist freundlich", "Du suchst einen Job mit Zusammenhalt", "Neu in der Stadt oder Jobwechsel", "Ob Frühaufsteher oder Nachteule", "Bei uns bist du kein Kollege, sondern Teil der Familie", "Wir haben noch Platz im Team"],
        b: ["mit fairem Gehalt", "mit starken Zuschlägen", "mit kostenloser Verpflegung", "mit tollen Kooperationspartnern", "mit Bonus für fleißige Fahrer", "mit freier Zeiteinteilung", "mit Aufstiegschancen", "mit netten Kolleginnen und Kollegen", "mit Ausbildung durch erfahrene Fahrer"],
        c: ["Bewirb dich einfach per Button – auch mündlich möglich!", "Ein Klick auf „Bewerbung“ genügt. 💎", "Schreib uns, wir melden uns schnell.", "Komm vorbei und fahr mit uns!", "Wir freuen uns auf dich! 🚕", "Starte noch heute bei uns!", "Wir lernen dich gern persönlich kennen."],
        button: "bewerbung"
    },
    allgemein: {
        anzahl: 200,
        titel: ["💎 Diamond Taxi", "🚕 Immer für dich da", "🌃 Los Santos fährt Diamond", "⭐ Fahren mit Stil", "🏙️ Überall in der Stadt", "🚖 Sicher ankommen", "🎩 Dein Taxi in Los Santos", "💫 Komfort auf jeder Fahrt", "🛣️ Wir bringen dich hin", "📍 Schnell zur Stelle"],
        a: ["Diamond Taxi ist überall in der Stadt", "Ob Tag oder Nacht", "Kurze Wege oder lange Strecken", "Ganz egal, wohin du willst", "Freundlich, pünktlich, zuverlässig", "Wenn du es eilig hast", "Für jede Fahrt der richtige Fahrer"],
        b: ["unsere Fahrer bringen dich sicher ans Ziel", "wir sind schnell bei dir", "du sitzt bequem und kommst entspannt an", "wir kennen jede Straße in Los Santos", "ein Anruf genügt", "bei uns steht der Fahrgast im Mittelpunkt", "wir fahren mit Herz und Verstand"],
        c: ["Diamond Taxi – einfach einsteigen. 💎", "Melde dich einfach bei uns! 🚕", "Dein Taxi wartet schon.", "Wir freuen uns auf dich als Fahrgast!", "Fahr mit uns, du wirst es nicht bereuen."],
        button: null
    },
    auftrag: {
        anzahl: 150,
        titel: ["🎩 Limousine buchen", "📦 Auftrag erteilen", "🗺️ Touren & Fahrten", "🚌 Großes Team, große Fahrt", "💼 Fahrten für Firmen", "🥂 Mit Stil ankommen", "📅 Jetzt Fahrt reservieren", "🎯 Dein Auftrag, unser Job"],
        a: ["Du brauchst eine Fahrt zu einer bestimmten Zeit", "Eine Limousine für den besonderen Anlass", "Ein Auftrag, der erledigt werden muss", "Eine Tour durch die Stadt", "Ob Hochzeit, Geschäftstermin oder Abend mit Freunden", "Du planst im Voraus"],
        b: ["wir kümmern uns zuverlässig darum", "unsere Fahrer sind pünktlich zur Stelle", "wir finden die passende Fahrt für dich", "du bekommst einen persönlichen Ansprechpartner", "wir fahren dich stilvoll ans Ziel"],
        c: ["Öffne einfach ein Ticket über den Button! 📦", "Einmal klicken, Auftrag erteilen. 💎", "Schreib uns über den Button, wir melden uns.", "Jetzt Auftrag anfragen – wir freuen uns!"],
        button: "auftrag"
    },
    event: {
        anzahl: 130,
        titel: ["🎉 Event geplant?", "🎊 Feiern mit Diamond Taxi", "🥳 Dein Event, unser Service", "🌟 Besondere Anlässe", "🎶 Party-Transfer", "🏆 Events mit Stil"],
        a: ["Du planst ein Event in Los Santos", "Ihr feiert und braucht sichere Fahrten", "Ein großer Abend steht an", "Du organisierst etwas Besonderes", "Eine Veranstaltung braucht gute Organisation"],
        b: ["unser Eventmanagement unterstützt dich", "wir sorgen für entspannte An- und Abreise", "wir planen gemeinsam mit dir", "wir machen deinen Abend unvergesslich", "wir sind mit unserem Team gern dabei"],
        c: ["Frag dein Event über den Button an! 🎉", "Ticket öffnen und loslegen. 💎", "Melde dich über den Button bei uns.", "Wir freuen uns auf dein Event!"],
        button: "event"
    },
    kooperation: {
        anzahl: 120,
        titel: ["🤝 Kooperation gesucht", "💼 Partner werden", "🏢 Zusammen stärker", "🤲 Gemeinsam erfolgreich", "📣 Für Unternehmen", "🔗 Partnerschaft mit Diamond"],
        a: ["Du führst ein Unternehmen in Los Santos", "Du suchst einen zuverlässigen Partner", "Deine Kunden brauchen sichere Fahrten", "Wir arbeiten gern mit starken Partnern", "Du möchtest dein Geschäft bekannter machen"],
        b: ["Diamond Taxi bietet dir faire Konditionen", "gemeinsam erreichen wir mehr", "wir haben bereits viele tolle Kooperationspartner", "wir sprechen offen über deine Wünsche", "wir bringen Gäste direkt zu dir"],
        c: ["Frag über den Button eine Kooperation an! 🤝", "Ticket öffnen, wir melden uns schnell. 💎", "Wir freuen uns auf deine Anfrage!", "Sprich uns einfach an."]
        , button: "kooperation"
    }
};

const EXTRA = ["Diamond Taxi 💎", "Fair, freundlich, zuverlässig.", "Wir sind für dich da!", "Qualität, auf die du dich verlassen kannst.", "Das Team von Diamond Taxi.", "Schnell, sicher, mit Stil. 🚕"];
// erste Runde ohne Zusatz, danach mit Zusatzsatz (mehr Kombinationen)
function base(s) { return s.a.length * s.b.length * s.c.length; }

function erzeuge() {
    const out = [];
    const rnd = prng(20261203);
    const gesehen = new Set();
    for (const [kat, s] of Object.entries(SETS)) {
        let n = 0, versuche = 0;
        while (n < s.anzahl && versuche++ < 20000) {
            const pick = arr => arr[Math.floor(rnd() * arr.length)];
            const titel = pick(s.titel);
            const text = `${pick(s.a)} – ${pick(s.b)}. ${pick(s.c)}` + (n >= base(s) ? " " + pick(EXTRA) : "");
            if (gesehen.has(text) || text.length > 200 || titel.length > 50) continue;
            gesehen.add(text);
            out.push({ titel, text, kat });
            n++;
        }
    }
    return out;
}

module.exports = { erzeuge, BUTTONS: Object.fromEntries(Object.entries(SETS).map(([k, v]) => [k, v.button])) };
