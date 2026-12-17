async function getFeatures() {

    // TODO 1: Obtener los datos desde KUNNA.

    // TODO 2: Procesar los datos recibidos.
    const measurements = processMeasurements(data);

    // TODO 3: Construir el vector de siete features.
    const features = buildFeatures(
    measurements,
    timeRange.predictionDate
    );
    // TODO 4: Devolver el vector.
    return features;
}


module.exports = {
    getFeatures
};