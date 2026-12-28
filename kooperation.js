// Die Diamond-Casino-Kooperation gibt es nicht mehr.
// Diese Datei ist absichtlich leer (macht nichts), damit auch ein alter Stand von index.js / events.js
// keine Casino-Nachrichten mehr sendet und nicht abstürzt.
const hinweis = async (interaction) => {
    try {
        if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({ content: "ℹ️ Die Casino-Kooperation gibt es nicht mehr.", ephemeral: true });
        }
    } catch (error) { /* egal */ }
};

module.exports = {
    tick: async () => {},
    handleKomponente: hinweis,
    schliesse: hinweis
};
