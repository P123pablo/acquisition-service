require("dotenv").config();
const app = require('./src/app');

const PORT = process("dotenv").config();

app.listen(PORT, () => {
    console.log(`Servidor en http://localhost:${PORT}`);
});