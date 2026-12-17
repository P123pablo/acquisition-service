const kunnaService = require(
    '../services/kunna.service'
);

const sampleService = require(
    '../services/sample.service'
);

function health(req, res) {

    res.status(200).json({
        status: 'ok',
        service: 'acquisition-service'
    });
}

async function createSample(req, res) {

    try {

        // Obtener el vector y sus metadatos de trazabilidad.
        const sampleData = await kunnaService.acquireSample();

        // Almacenar la muestra
        const sample = await sampleService.saveSample(sampleData);

        // Construir la respuesta según el contrato
        res.status(201).json({
            dataId: sample._id,
            features: sample.features,
            featureCount: sample.featureCount,
            createdAt: sample.createdAt
        });

    } catch (error) {

        console.error('Error al adquirir o guardar la muestra:', error.message);

        res.status(error.status || 500).json({
            message: error.status === 502 || error.status === 504
                ? error.message
                : 'Internal server error'
        });
    }
}

module.exports = {
    health,
    createSample
};
