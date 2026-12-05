// 1000 Werbe-Anzeigen (In-Character, ohne "IC", ohne Discord-Begriffe), deterministisch aus Bausteinen erzeugt.
// Kategorien: bewerbung, allgemein, tag, nacht, auftrag, event, kooperation
function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SETS = {
    bewerbung: {
        anzahl: 250,
        titel: ["🚕 Fahrer gesucht!", "💎 Werde Teil des Teams", "📝 Jetzt bewerben!", "🌟 Dein Traumjob wartet", "🚖 Starte bei uns durch", "💼 Jobs bei Diamond Taxi", "🔥 Wir stellen ein!", "🤝 Verstärkung gesucht", "✨ Dein Start bei uns", "🗣️ Einfach vorbeikommen", "💸 Faires Gehalt!", "🌙 Nachtzuschläge kassieren", "🚗 Exklusive Fahrzeuge", "🍽️ Kostenlose Verpflegung", "🚀 Karriere im Taxi"],
        a: [
            "Diamond Taxi sucht neue Mitarbeiter",
            "Wir bieten ein attraktives Startgehalt",
            "Du suchst einen Job mit Zusammenhalt",
            "Wir erweitern unser Team und haben freie Plätze",
            "Bei uns verdienst du fair und fährst mit Stil",
            "Du fährst gern und bist freundlich",
            "Du willst mehr als nur einen Job",
            "Neuer Job gefällig? Diamond Taxi stellt ein"
        ],
        b: [
            "faires Gehalt, Nachtzuschläge und Fahrtenzuschläge",
            "exklusive Fahrzeuge und exklusive Kooperationen",
            "kostenlose Verpflegung und ein starkes Team",
            "Zuschläge für Nacht und Fahrten, dazu kostenlose Verpflegung",
            "exklusive Fahrzeuge, faires Gehalt und vieles mehr",
            "Nachtzuschläge, Fahrtenzuschläge und exklusive Kooperationen",
            "ein faires Gehalt, kostenlose Verpflegung und exklusive Fahrzeuge",
            "faire Bezahlung, tolle Kooperationen und Zuschläge für jede Fahrt"
        ],
        c: [
            "Bewirb dich einfach über das Tablet!",
            "Bewerben geht ganz einfach über das Tablet.",
            "Komm einfach beim Taxi vorbei und bewirb dich mündlich – keine Bewerbung nötig!",
            "Bewirb dich über das Tablet oder komm direkt zum Taxi.",
            "Du kannst dich mündlich bewerben – komm einfach zum Taxi!",
            "Ob Tablet oder persönlich am Taxi: Wir freuen uns auf dich! 💎",
            "Keine lange Bewerbung nötig – sprich uns einfach am Taxi an!"
        ],
        d: ["", "", " Diamond Taxi 💎", " Wir freuen uns auf dich! 🚕", " Starte noch heute!", " Dein Team wartet schon.", " Fahr mit uns!"]
    },
    allgemein: {
        anzahl: 150,
        titel: ["💎 Diamond Taxi", "🚕 Immer für euch da", "🌆 Los Santos fährt Diamond", "⭐ Fahren mit Stil", "🏙️ Überall in der Stadt", "🚖 Sicher ankommen", "📞 Handy raus, anrufen!", "🛣️ Wir bringen dich hin"],
        a: [
            "Diamond Taxi – schnell, zuverlässig und immer für euch da",
            "Egal wohin, wir bringen euch sicher ans Ziel",
            "Deine Couch vermisst dich, dein Kühlschrank wartet und du latschst durch Los Santos",
            "Keine Lust mehr zu laufen",
            "Diamond Taxi ist überall in der Stadt",
            "Dein Partner, wenn du eine Fahrt brauchst",
            "Du brauchst eine Fahrt"
        ],
        b: [
            "Diamond Taxi fährt dich kostenlos heim",
            "wir holen dich ab, wo du gerade bist",
            "unsere Fahrer sind freundlich und kennen jede Straße",
            "wir sind schnell bei dir",
            "bei uns kommst du entspannt an",
            "wir fahren dich sicher und bequem",
            "du steigst ein, wir erledigen den Rest"
        ],
        c: [
            "Handy raus, anrufen!",
            "Ruf uns an oder schick uns einen Dispatch.",
            "Einfach anrufen – wir kommen!",
            "Erreichbar per Anruf oder Dispatch. 📞",
            "Melde dich telefonisch oder per Dispatch bei uns.",
            "Anrufen, einsteigen, ankommen. 🚕"
        ],
        d: ["", "", " Diamond Taxi 💎", " Fahr mit uns!", " Wir freuen uns auf dich!"]
    },
    tag: {
        anzahl: 150,
        titel: ["☀️ Guten Tag, Los Santos!", "🚕 Tagsüber unterwegs", "🌞 Fahrt gefällig?", "🏙️ Dein Taxi am Tag", "🛍️ Zum Shoppen, zur Arbeit", "📞 Jetzt anrufen!", "☕ Entspannt durch den Tag"],
        a: [
            "Termin, Einkauf oder Arbeit",
            "Du musst heute noch quer durch die Stadt",
            "Du bist spät dran",
            "Die Sonne scheint, aber dir ist nicht nach Laufen",
            "Kein eigenes Auto dabei",
            "Du hast viel vor heute"
        ],
        b: [
            "Diamond Taxi bringt dich schnell und sicher ans Ziel",
            "wir holen dich ab und fahren dich hin",
            "unsere Fahrer sind pünktlich und freundlich",
            "du sparst Zeit und kommst entspannt an",
            "wir kennen den schnellsten Weg durch Los Santos",
            "mit uns kommst du bequem durch den Verkehr"
        ],
        c: [
            "Handy raus und anrufen!",
            "Ruf uns an oder sende einen Dispatch.",
            "Wir sind telefonisch und per Dispatch erreichbar. 📞",
            "Einfach melden – wir kommen sofort!",
            "Anrufen genügt. 🚕"
        ],
        d: ["", " Diamond Taxi 💎", " Fahr mit uns!", " Dein Taxi am Tag.", " Wir freuen uns auf dich!"]
    },
    nacht: {
        anzahl: 150,
        titel: ["🌙 Dein Bett wartet!", "🌃 Nachts sicher heim", "🌌 Los Santos bei Nacht", "🏠 Wir bringen dich heim", "🍻 Feierabend? Wir fahren!", "📞 Nachts erreichbar", "😴 Ab nach Hause!"],
        a: [
            "Hey, dein Bett wartet schon auf dich",
            "Warum läufst du nachts durch Los Santos",
            "Die Party war gut, der Heimweg ist weit",
            "Es ist spät und du bist müde",
            "Nachts ist die Stadt gefährlich genug",
            "Dein Kühlschrank und deine Couch warten auf dich"
        ],
        b: [
            "wir bringen dich kostenlos nach Hause",
            "Diamond Taxi fährt dich sicher heim",
            "wir holen dich ab, wo du gerade stehst",
            "unsere Nachtschicht ist für dich da",
            "steig einfach ein, wir bringen dich ans Ziel",
            "geh nicht allein – wir fahren dich"
        ],
        c: [
            "Einfach anrufen oder Dispatch schicken!",
            "Du erreichst uns telefonisch oder per Dispatch. 📞",
            "Handy raus, anrufen, einsteigen.",
            "Melde dich per Anruf oder Dispatch bei uns.",
            "Ein Anruf genügt – wir kommen! 🚕"
        ],
        d: ["", " Diamond Taxi 💎", " Gute Nacht, Los Santos!", " Komm sicher heim.", " Wir sind für dich da!"]
    },
    auftrag: {
        anzahl: 120,
        titel: ["🎩 Limousine buchen", "📦 Auftrag erteilen", "🗺️ Touren & Fahrten", "🚌 Große Fahrt, großes Team", "💼 Fahrten für Firmen", "🥂 Mit Stil ankommen", "📅 Fahrt reservieren"],
        a: [
            "Du brauchst eine Limousine für einen besonderen Anlass",
            "Du hast einen Auftrag, der erledigt werden muss",
            "Du planst eine Tour durch die Stadt",
            "Hochzeit, Geschäftstermin oder Abend mit Freunden",
            "Du möchtest stilvoll vorfahren"
        ],
        b: [
            "Diamond Taxi kümmert sich zuverlässig darum",
            "unsere Fahrer sind pünktlich zur Stelle",
            "wir finden die passende Fahrt für dich",
            "wir fahren dich stilvoll ans Ziel",
            "mit unseren exklusiven Fahrzeugen kommst du an"
        ],
        c: [
            "Ruf uns an oder schick einen Dispatch!",
            "Sprich uns einfach an – telefonisch oder persönlich am Taxi.",
            "Melde dich per Anruf oder Dispatch bei uns. 📞",
            "Jetzt Auftrag erteilen – wir freuen uns!"
        ],
        d: ["", " Diamond Taxi 💎", " Fahren mit Stil.", " Wir freuen uns auf dich!", " Zuverlässig und pünktlich."]
    },
    event: {
        anzahl: 90,
        titel: ["🎉 Event geplant?", "🎊 Feiern mit Diamond Taxi", "🥳 Dein Event, unser Service", "🌟 Besondere Anlässe", "🎶 Party-Transfer", "🏆 Events mit Stil"],
        a: [
            "Du planst ein Event in Los Santos",
            "Ihr feiert und braucht sichere Fahrten",
            "Ein großer Abend steht an",
            "Du organisierst etwas Besonderes"
        ],
        b: [
            "unser Eventmanagement unterstützt dich",
            "wir sorgen für entspannte An- und Abreise",
            "wir planen gemeinsam mit dir",
            "wir machen euren Abend unvergesslich"
        ],
        c: [
            "Sprich uns einfach an – telefonisch oder persönlich am Taxi!",
            "Ruf uns an oder schick einen Dispatch. 📞",
            "Wir freuen uns auf dein Event! 🎉",
            "Melde dich bei uns, wir planen mit dir."
        ],
        d: ["", " Diamond Taxi 💎", " Feiert mit Stil!", " Wir sind dabei!", " Gemeinsam wird es groß."]
    },
    kooperation: {
        anzahl: 90,
        titel: ["🤝 Kooperation gesucht", "💼 Partner werden", "🏢 Zusammen stärker", "🤲 Gemeinsam erfolgreich", "📣 Für Unternehmen", "🔗 Partnerschaft mit Diamond"],
        a: [
            "Du führst ein Unternehmen in Los Santos",
            "Du suchst einen zuverlässigen Partner",
            "Deine Kunden brauchen sichere Fahrten",
            "Wir arbeiten gern mit starken Partnern"
        ],
        b: [
            "Diamond Taxi bietet dir faire Konditionen",
            "gemeinsam erreichen wir mehr",
            "wir haben bereits tolle Kooperationspartner",
            "wir bringen Gäste direkt zu dir"
        ],
        c: [
            "Sprich uns einfach an – telefonisch oder persönlich am Taxi!",
            "Ruf uns an oder schick einen Dispatch. 📞",
            "Wir freuen uns auf deine Anfrage!",
            "Melde dich bei uns, wir sprechen offen über alles."
        ],
        d: ["", " Diamond Taxi 💎", " Zusammen sind wir stärker.", " Wir freuen uns auf dich!"]
    }
};

function erzeuge() {
    const out = [];
    const rnd = prng(20261205);
    const gesehen = new Set();
    for (const [kat, s] of Object.entries(SETS)) {
        let n = 0, versuche = 0;
        while (n < s.anzahl && versuche++ < 50000) {
            const pick = arr => arr[Math.floor(rnd() * arr.length)];
            const titel = pick(s.titel);
            const text = `${pick(s.a)} – ${pick(s.b)}. ${pick(s.c)}${pick(s.d)}`;
            if (gesehen.has(text) || text.length > 200 || titel.length > 50) continue;
            gesehen.add(text);
            out.push({ titel, text, kat });
            n++;
        }
    }
    return out;
}

module.exports = { erzeuge };
