const railwayNetwork = (function() {
    const interspace = 150;
    let stations = {};
    let nodes = [];
    let objnodes = {};
    let edges = [];
    let canvasManager;
    
    function init(manager) {
        canvasManager = manager;
        // Configurar callbacks para el cálculo del tamaño del contenido
        canvasManager.setContentSizeCallbacks(contentWidth, contentHeight);
        // Configurar el callback de dibujo
        canvasManager.setDrawCallback(drawContent);
    }
    
    function addStation() {
        const input = document.getElementById('stationName').value.trim();
        const match = input.match(/^(T|P)\s*[^a-zA-Z]*(.*)/i);
        let type = 'P';
        let name = input;
        
        if (match) {
            type = match[1].toUpperCase();
            name = match[2].trim() || name;
        }
        
        const count = parseInt(document.getElementById('platformCount').value);
        if (!name || isNaN(count) || count <= 0) return;
        if (stations[name]) {
            alert(`Estación ${name} ya existe.`);
            return;
        }
        stations[name] = {
            name,
            type,
            x: 0,
            y: 0,
            platforms: []
        };

        for (let i = 0; i < count; i++) {
            const node = {
                label: `${name}-Andén${i + 1}`,
                station: name,
                text: `${i + 1}`,
                x: 0,
                y: 0,
                outgoing: []
            };
            nodes.push(node);
            objnodes[node.label] = node;
            stations[name].platforms.push(node);
            updateSelectOptions(node);
        }

        updateSelectTerminals(name);

        draw();
    }

    function deleteStationFromInput() {
        const name = document.getElementById("stationToDelete").value.trim();
        if (name) {
            deleteStation(name);
        }
    }

    function deleteStation(name) {
        if (!stations[name]){
            alert(`Estación ${name} no encontrada.`);   
            return;
        }
        nodes = nodes.filter(n => {
                n.outgoing = n.outgoing.filter(label => objnodes[label].station !== name);
                return n.station !== name
            });
        objnodes = Object.fromEntries(nodes.map(n => [n.label, n]));
        edges = edges.filter(e => (e.from.station !== name) && (e.to.station !== name));
        delete stations[name];

        draw();
    }

    function notifyDataChanged() {
        eventBus.publish('networkChanged', {
            stations: stations,
            edges: edges,
            nodes: nodes,
            objnodes: objnodes
        });
    }

    function updateSelectOptions(node) {
        const fromSelect = document.getElementById('fromNode');
        const toSelect = document.getElementById('toNode');

        const optionFrom = document.createElement('option');
        optionFrom.value = node.label;
        optionFrom.text = node.label;
        fromSelect.appendChild(optionFrom);

        const optionTo = document.createElement('option');
        optionTo.value = node.label;
        optionTo.text = node.label;
        toSelect.appendChild(optionTo);
    }

    function updateSelectTerminals(name) {
        const terminalSelect = document.getElementById('terminal');

        if (stations[name].type == "T"){
            const optionTerminal = document.createElement('option');
            optionTerminal.value = name;
            optionTerminal.text = name;
            terminalSelect.appendChild(optionTerminal);
        }
    }

    function addConnection() {
        const from = objnodes[document.getElementById('fromNode').value];
        const to = objnodes[document.getElementById('toNode').value];
        if (from.label === to.label) return;
        if (!edges.some(edge => ((edge.from.label === from.label) && (edge.to.label === to.label)))){
            edges.push({ from : from, to : to });
            if (from.outgoing.every(label=> label!=to.label)){
                from.outgoing.push(to.label)
            }
        }
        draw();
    }

    function removeConnection() {
        const from = objnodes[document.getElementById('fromNode').value];
        const to = objnodes[document.getElementById('toNode').value];
        edges = edges.filter(edge => {
            let cond = (edge.from.label === from.label && edge.to.label === to.label);
            if (cond){
                from.outgoing = from.outgoing.filter(label => label != to.label);
            }
            return !cond
        });
        draw();
    }
    
    function calculateLayout() {
        const realTerminals = Object.keys(stations).filter(name => {
            if (stations[name].type === 'T') return true;
            
            const platforms = stations[name].platforms;
            return !edges.some(edge => 
                platforms.some(p => p.label === edge.to.label)
            );
        });

        const visited = new Set();
        const queue = [...realTerminals.map(name => ({name, level: 0}))];
        const stationLevels = {};

        while (queue.length > 0) {
            const {name, level} = queue.shift();
            if (visited.has(name)) continue;

            visited.add(name);
            stationLevels[name] = level;

            stations[name].platforms.forEach(platform => {
                edges.filter(e => e.from.label == platform.label).forEach(e => {
                    const toNode = nodes.find(n => n.label == e.to.label);
                    if (toNode && !visited.has(toNode.station)) {
                        queue.push({
                            name: toNode.station,
                            level: level + (stations[toNode.station].type === 'P' ? 1 : 0)
                        });
                    }
                });
            });
        }

        const levels = {};
        Object.keys(stationLevels).forEach(name => {
            const level = stationLevels[name];
            if (!levels[level]) levels[level] = [];
            levels[level].push(name);
        });

        Object.keys(levels).forEach(level => {
            const levelStations = levels[level];
            const totalWidth = levelStations.reduce((sum, name) => 
                sum + stations[name].platforms.length * 30 + 40, 0) + 
                (levelStations.length - 1) * 80;

            let x = (contentWidth() - totalWidth) / 2;
            levelStations.forEach(name => {
                stations[name].x = x + (stations[name].platforms.length * 30 + 40) / 2;
                stations[name].y = 100 + level * interspace;
                
                stations[name].platforms.forEach((p, i) => {
                    p.x = x + 20 + i * 30;
                    p.y = stations[name].y + 40;
                });

                x += stations[name].platforms.length * 30 + 40 + 80;
            });
        });
    }

    function draw() {
        calculateLayout(); 
        notifyDataChanged();
        if (canvasManager) {
            canvasManager.startAnimation(); // Esto activará el dibujo a través del callback
        }
    }

    function drawContent(ctx, currentScale) {
        // Limpiar el canvas (esto ahora lo hace CanvasManager)
        
        // Dibujar conexiones con curvas Poligonales
        ctx.beginPath();
        edges.forEach(edge => {
            const fromNode = nodes.find(n => n.label == edge.from.label);
            const toNode = nodes.find(n => n.label == edge.to.label);
            if (fromNode && toNode) {
                const fromStation = stations[fromNode.station];
                const toStation = stations[toNode.station];
                
                if (Math.abs(fromNode.y-toNode.y)<100){
                    // Ajustar puntos de control para rectas más naturales
                    const cp1 = {
                        x: fromNode.x + (toNode.x - fromNode.x) * 0.2,
                        y: fromNode.y + ((toNode.x - fromNode.x)/(200+Math.abs(toNode.x - fromNode.x)))*interspace/2
                    };
                    const cp2 = {
                        x: toNode.x - (toNode.x - fromNode.x) * 0.2,
                        y: fromNode.y + ((toNode.x - fromNode.x)/(200+Math.abs(toNode.x - fromNode.x)))*interspace/2
                    };
                    
                    ctx.moveTo(fromNode.x, fromNode.y);
                    ctx.lineTo(cp1.x,cp1.y);
                    ctx.lineTo(cp2.x,cp2.y);
                    ctx.lineTo(toNode.x,toNode.y);
                    
                    // Flecha en el tercio final de la conexión
                    const arrowPos = {
                        x: (cp1.x+cp2.x) * 0.5,
                        y: (cp1.y+cp2.y) * 0.5
                    };
                    const angle = Math.atan2(cp2.y - cp1.y, cp2.x - cp1.x);
                    ctx.moveTo(arrowPos.x, arrowPos.y);
                    ctx.lineTo(
                        arrowPos.x - 10 * Math.cos(angle - Math.PI/6),
                        arrowPos.y - 10 * Math.sin(angle - Math.PI/6)
                    );
                    ctx.moveTo(arrowPos.x, arrowPos.y);
                    ctx.lineTo(
                        arrowPos.x - 10 * Math.cos(angle + Math.PI/6),
                        arrowPos.y - 10 * Math.sin(angle + Math.PI/6)
                    );
                }else{
                    // Ajustar puntos de control para rectas más naturales
                    const cp1 = {
                        x: fromNode.x + (toNode.x - fromNode.x) * 0.5 +2*Math.sign(fromNode.y-toNode.y),
                        y: fromNode.y + (toNode.y - fromNode.y) * 0.3
                    };
                    const cp2 = {
                        x: toNode.x - (toNode.x - fromNode.x) * 0.5 +2*Math.sign(fromNode.y-toNode.y),
                        y: toNode.y - (toNode.y - fromNode.y) * 0.3
                    };
                    
                    ctx.moveTo(fromNode.x, fromNode.y);
                    ctx.lineTo(cp1.x,cp1.y);
                    ctx.lineTo(cp2.x,cp2.y);
                    ctx.lineTo(toNode.x,toNode.y);
                    
                    // Flecha en el tercio final de la conexión
                    const arrowPos = {
                        x: (cp1.x+cp2.x) * 0.5,
                        y: (cp1.y+cp2.y) * 0.5
                    };
                    const angle = Math.atan2(cp2.y - cp1.y, cp2.x - cp1.x);
                    ctx.moveTo(arrowPos.x, arrowPos.y);
                    ctx.lineTo(
                        arrowPos.x - 10 * Math.cos(angle - Math.PI/6),
                        arrowPos.y - 10 * Math.sin(angle - Math.PI/6)
                    );
                    ctx.moveTo(arrowPos.x, arrowPos.y);
                    ctx.lineTo(
                        arrowPos.x - 10 * Math.cos(angle + Math.PI/6),
                        arrowPos.y - 10 * Math.sin(angle + Math.PI/6)
                    );
                }
            }
        });
        ctx.strokeStyle = '#555';
        ctx.lineWidth = 2/currentScale; // Ajustar grosor según zoom
        ctx.stroke();

        // Dibujar estaciones
        Object.values(stations).forEach(station => {
            const width = station.platforms.length * 30 + 60;
            const height = 70;
            
            // Fondo de estación (color según tipo)
            ctx.fillStyle = station.type === 'T' ? 
                'rgba(255, 200, 200, 0.3)' : 'rgba(200, 200, 255, 0.3)';
            ctx.fillRect(
                station.x - width/2, 
                station.y - 10, 
                width, 
                height
            );
            ctx.strokeStyle = station.type === 'T' ? '#f88' : '#88f';
            ctx.lineWidth = 2/currentScale;
            ctx.strokeRect(
                station.x - width/2, 
                station.y - 10, 
                width, 
                height
            );
            
            // Nombre de estación con indicador de tipo
            ctx.fillStyle = '#000';
            ctx.font = `bold ${14/currentScale}px Arial`;
            ctx.textAlign = 'center';
            ctx.fillText(
                `${station.name} (${station.type})`, 
                station.x, 
                station.y
            );
            
            // Andenes
            station.platforms.forEach(platform => {
                ctx.beginPath();
                ctx.arc(platform.x, platform.y, 8/currentScale, 0, Math.PI * 2);
                ctx.fillStyle = station.type === 'T' ? '#ffaaaa' : '#aaaaff';
                ctx.fill();
                ctx.strokeStyle = '#333';
                ctx.lineWidth = 1/currentScale;
                ctx.stroke();
                
                // Número de andén
                ctx.fillStyle = '#000';
                ctx.font = `${12/currentScale}px Arial`;
                ctx.textAlign = 'left';
                ctx.fillText(
                    platform.text, 
                    platform.x + 12/currentScale, 
                    platform.y + 4/currentScale
                );
            });
        });
    }
    
    function contentWidth() {
        if (Object.keys(stations).length === 0) return 1000; // Valor por defecto
        return Math.max(...Object.values(stations).map(s => s.x + s.platforms.length * 30 + 30)) - 
            Math.min(...Object.values(stations).map(s => s.x - s.platforms.length * 30 - 30));
    }

    function contentHeight() {
        if (Object.keys(stations).length === 0) return 800; // Valor por defecto
        return Math.max(...Object.values(stations).map(s => s.y + 100)) - 
            Math.min(...Object.values(stations).map(s => s.y - 100)) + 200;
    }

    function findNode(stationName, platformNum) {
        // Buscar la estación
        const station = stations[stationName];
        if (!station) return null;

        // Buscar el andén específico (asumiendo que platformNum empieza en 1)
        const platform = station.platforms.find(p => 
            p.text === platformNum.toString() || 
            p.label.includes(`Andén${platformNum}`)
        );

        return platform || null;
    }

    function saveConfiguration() {
        // Crear objeto con los datos a guardar
        const config = {
            stations: JSON.parse(JSON.stringify(stations)), // Deep copy
            nodes: JSON.parse(JSON.stringify(nodes)),
        };

        // Convertir a JSON
        const configJSON = JSON.stringify(config, null, 2);
        
        // Crear blob y descargar
        const blob = new Blob([configJSON], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        // Crear enlace de descarga
        const a = document.createElement('a');
        a.href = url;
        a.download = 'new_railway_config.json';
        document.body.appendChild(a);
        a.click();
        
        // Limpiar
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 0);
    }

    function calculateEdgesFromNodes(nodes) {
        const edges = [];   
        nodes.forEach(node => {
            node.outgoing.forEach(outgoingLabel => {
                const toNode = nodes.find(n => n.label === outgoingLabel);
                if (toNode) {   
                    edges.push({ from: node, to: toNode });
                }
            });
        });
        return edges;
    }

    function restoreStationReferences(stations, objnodes) {
        for (const station of Object.values(stations)) {
            station.platforms = station.platforms.map(nnode => {
                const node = objnodes[nnode.label];
                if (!nnode) throw new Error(`No se encontró el nodo ${nnode.label}`);
                return node;
            });
        }
    }

    function loadConfiguration() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        
        input.onchange = e => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = event => {
                try {
                    const config = JSON.parse(event.target.result);
                    
                    // Validar la estructura del archivo
                    if (!config.stations || !config.nodes) {
                        throw new Error("Formato de archivo inválido");
                    }
                    
                    // Validar estructura de los datos
                    const isValid = config.nodes.every(n => n.label !== undefined) &&
                        Object.values(config.stations).every(s => s.name && s.type && s.platforms);
                    if (!isValid) {
                        throw new Error("Datos corruptos en el archivo");
                    }
                    
                    // Asignar los nuevos datos
                    nodes = config.nodes;
                    stations = config.stations;
                    objnodes = Object.fromEntries(nodes.map(n => [n.label, n]));
                    edges = calculateEdgesFromNodes(nodes);
                    restoreStationReferences(stations, objnodes);
                    
                    // Actualizar selects
                    document.getElementById('fromNode').innerHTML = '';
                    document.getElementById('toNode').innerHTML = '';
                    document.getElementById('terminal').innerHTML = '';
                    
                    nodes.forEach(updateSelectOptions);
                    Object.keys(stations).forEach(updateSelectTerminals);
                    
                    // Redibujar
                    draw();
                    
                    alert("Configuración cargada correctamente");
                } catch (error) {
                    console.error("Error al cargar configuración:", error);
                    alert("Error al cargar el archivo: " + error.message);
                }
            };
            
            reader.readAsText(file);
        };
        
        input.click();
    }

    function resetView() {
        if (canvasManager) {
            canvasManager.resetView();
        }
    }

    return {
        init,
        addStation,
        deleteStationFromInput,
        deleteStation,
        addConnection,
        removeConnection,
        draw,
        contentWidth,
        contentHeight,
        findNode,
        loadConfiguration,
        saveConfiguration,
        resetView
    };
})();