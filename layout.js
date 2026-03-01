const layout = (function() {

    function layoutAlmostPlanarGraph(stations, lines) {
        const nodes = Object.values(stations).map(station => ({
            id: station.name
        }));

        const stationMap = Object.fromEntries(nodes.map(n => [n.id, n]));

        // Creamos enlaces solo entre estaciones consecutivas en cada línea
        const links = [];
        for (const line of lines) {
            for (let i = 0; i < line.stops.length - 1; i++) {
                links.push({
                    source: line.stops[i],
                    target: line.stops[i + 1],
                    lineName: line.start + " - " + line.end
                });
            }
        }

        const width = 800;
        const height = 600;

        // Crear simulación
        const simulation = d3.forceSimulation(nodes)
            .force("link", d3.forceLink(links).id(d => d.id).distance(100).strength(1))
            .force("charge", d3.forceManyBody().strength(-200))
            .force("center", d3.forceCenter(width / 2, height / 2))
            .stop(); // Detenemos la animación automática

        // Ejecutar pasos de simulación en bloque
        for (let i = 0; i < 300; ++i) simulation.tick();

        const result = {};
        for (const node of nodes) {
            result[node.id] = { x: node.x, y: node.y };
        }
        return result;
    }

    // Devuelve el API público
    return {
        layoutAlmostPlanarGraph
    };
})();