require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./src/app');

const PORT = process.env.PORT || 3001;

async function iniciar() {
    if (!process.env.MONGO_URI) throw new Error('Falta configurar MONGO_URI');

    // No aceptar peticiones hasta que sea posible guardar las muestras.
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    console.log('Conectado a MongoDB');
    app.listen(PORT, () => {
        console.log(`Servidor en http://localhost:${PORT}`);
    });
}

iniciar().catch(error => {
    console.error('Error al iniciar el servidor:', error.message);
    process.exit(1);
});
