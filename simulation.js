const simulation = (function() {

    let networkData = {};
    let nodegoodfrec = {}; // {nodeId: frequency}
    const startingmodels = 3;
    const steps = 100;
    const grad_increment = 0.1; // En porcentaje cuánto varía la probabilidad de bifurcación para calcular el gradiente 
    //IMPORTANTE: 0<grad_increment<0.5
    //Si el andén con mayor frecuencia ve un tren cada minuto el de menos ve uno cada hora y media etc. No se puede modificar por el usuario ya que podría dar errores de runtime. 
    const highesttolowestfrecratio = 90
    //El máximo de paradas en una línea es 50
    const maxlinelength = 50;
    const linewidth = 5;
    const gridlength = 200;

    const terminal_weight = 1;
    const frec_weight = 0;

    let canvasManager;
    let currentModelIndex = 0;
    let markovModels = [];
    let animationFrameId = null;
    let Terminals = [];
    let TerminalFrec = {};

    function init(manager) {
        // Cambiar a resultsCanvasManager para mantener consistencia
        canvasManager = manager;
        eventBus.subscribe('networkChanged', function(data) {
            networkData = data;
        });
        // Configurar el callback de dibujo correctamente
        canvasManager.setDrawCallback(drawMiniatureModels);
    }

    function updateTerminals() {
        if (networkData && networkData.stations) {
            Terminals = Object.keys(networkData.stations).filter(name => {
                return networkData.stations[name] && networkData.stations[name].type === 'T';
            });
        } else {
            Terminals = [];
        }
    }
    
    function resetTerminalFrec() {
        updateTerminals();
        for (const terminalId in Terminals){
            TerminalFrec[Terminals[terminalId]] = 1/20;
        }
    }

    function fillTerminalFrec() {
        updateTerminals();
        for (const terminalId in Terminals){
            const terminal = Terminals[terminalId];
            if (!(terminal in Object.keys(TerminalFrec))){
                TerminalFrec[terminal]= 1/20;
            }
        }
    }

    let nodemaxfrec = 3; // Frecuencia máxima de un nodo, se le adjudica al nodo más denso, permitiendo relacionar freceuncias con densidades de nodos

    function FrecCond() {
        const input = document.getElementById('stationName2').value.trim();
        const frec = 1/parseInt(document.getElementById('frecuency').value);
        
        // Extraer número de andén y nombre de estación
        const match = input.match(/^Andén(\d+)\s+(.*)/i) || input.match(/(\d+)\s+(.*)/i);
        
        if (!match || isNaN(frec)) {
            alert("Formato incorrecto. Use: AndénX NombreEstación o X NombreEstación");
            return;
        }

        const platformNum = parseInt(match[1]);
        const stationName = match[2].trim();
        
        // Buscar el nodo correspondiente
        const targetNode = railwayNetwork.findNode(stationName, platformNum);
        
        if (!targetNode) {
            alert(`No se encontró el andén ${platformNum} en ${stationName}`);
            return;
        }

        // Asignar frecuencia al nodo
        nodegoodfrec[targetNode.label] = frec;
        updateFrequencyDisplay()
    }

    function maxFrecCond() {
        period =  document.getElementById("maxfrecuency").value;
        if (period){
            nodemaxfrec = 1/(period + 1); // Añadimos 1 para evitar división por cero y porque no existe el caso de que el periodo sea menor que 1
        }
    }

    function deletFrecCond() {
        // Implementación de la función
    }

    function deletAllFrecCond() {
        // Verificar si hay frecuencias para eliminar
        if (Object.keys(nodegoodfrec).length === 0) {
            alert("No hay frecuencias acumuladas para eliminar");
            return;
        }
        
        // Mostrar confirmación
        const confirmar = confirm(`¿Estás seguro que deseas eliminar TODAS las frecuencias configuradas?\n\nEsto afectará a ${Object.keys(nodegoodfrec).length} andenes.`);
        
        if (confirmar) {
            // Vaciar el objeto
            nodegoodfrec = {};
            console.log("Todas las frecuencias han sido eliminadas");
            updateFrequencyDisplay();
            alert("Todas las frecuencias han sido eliminadas");
        } else {
            console.log("Eliminación cancelada");
        }
    }

    function TerminalFrecCond() {
        updateTerminals();
        const terminal = document.getElementById('terminal').value;
        const period = parseInt(document.getElementById('Tfrecuency').value);
        TerminalFrec[terminal]=1/period;
        updateFrequencyDisplay();
    }

    // Función auxiliar para mostrar frecuencias (usada en FrecCond)
    function updateFrequencyDisplay() {
        const display = document.getElementById('frequencyDisplay') || createFrequencyDisplay();
        display.innerHTML = Object.keys(nodegoodfrec).length + Object.keys(TerminalFrec).length > 0 
            ? `<h4>Frecuencias configuradas:</h4>${
                Object.entries(nodegoodfrec).map(([label, freq]) => 
                  `<div>${label}: ${1/freq}</div>`
                ).join('')+
                Object.entries(TerminalFrec).map(([name, freq]) => 
                  `<div>${name}: ${1/freq}</div>`
                ).join('')
              }`
            : '<p>No hay frecuencias configuradas</p>';
    }

    function createFrequencyDisplay() {
        const div = document.createElement('div');
        div.id = 'frequencyDisplay';
        div.style.margin = '10px';
        div.style.padding = '10px';
        div.style.border = '1px solid #ccc';
        document.querySelector('.simulation_controls').appendChild(div);
        return div;
    }
    
    // Función para obtener frecuencias (por si railwayNetwork necesita acceder)
    function getNodeFrequencies() {
        return nodegoodfrec;
    }

    function truncar(num) {
        return Math.trunc(num * 1000) / 1000;
    }

    function generarProbabilidadesAleatorias(n) {
        if (n==1){
            return [1];
        } else if (n==0){
            return [];
        } else if (n<0){
            console.warn("Número de bifurcaciones negativo, devolviendo un array vacío");
            return [];
        }
        // Genera n números aleatorios normalizados para que sumen 1
        let aleatorios = Array.from({ length: n }, () => Math.random());
        let suma = aleatorios.reduce((a, b) => a + b, 0);
        return aleatorios.map(v => v / suma);
    }

    function costfunct(node_densities) {
        let cost = 0;
        //El valor máximo de V tendrá que ser la frecuencia máxima ALCANZADA por la red (nodemaxfrec) --> M/maxfrec = V[i]/frec[i] --> 0 < frec[i] = maxfrec*V[i]/M <= maxfrec
        const M = Math.max(...Object.values(node_densities));
        cost = Object.entries(TerminalFrec).reduce((costt,[name,frec])=> costt + terminal_weight*Math.pow(frec - nodemaxfrec*networkData.stations[name].platforms.reduce((acc,node)=>acc + node_densities[node.label],0)/M,2),cost);
        cost = Object.entries(nodegoodfrec).reduce((costt,[label,frec]) => costt + frec_weight*Math.pow(frec - nodemaxfrec*node_densities[label]/M,2),cost);
        return cost;
    }

    function train_model() {
        updateTerminals();
        fillTerminalFrec();
        console.log(Terminals, TerminalFrec);
        // Implementación de la función de descenso por gradiente

        let candidates = [];
        let outgoingprobability = {};
        //Creamos y entrenamos un número de modelos iniciales aleatorios 
        for (i=0;i<Math.min(startingmodels,100);i++){
            // Vamos a remover las matrices para un proceso más limpio
            for (const node of networkData.nodes){
                //Asignamos probabilidad a las bifurcaciones aprovechando que outgoing es un array y por tanto utilizamos su orden
                const probabilidades = generarProbabilidadesAleatorias(node.outgoing.length);
                outgoingprobability[node.label] = probabilidades;
            }
            if (Object.values(outgoingprobability).every(prob => prob.length<2)) {
                console.warn("No se han encontrado bifurcaciones en la red");
                return [[outgoingprobability, markovSteadyState(outgoingprobability)]];
            }

            //El vector estacionario da una densidad de probabilidad de dónde están los trenes cuando la red está funcionando de forma estable, la densidad se correla linealmente con las frecuencias
            
            let gradient = Object.fromEntries(networkData.nodes.map(node => [node.label, Array(node.outgoing.length).fill(0)]));
            for (let iii=0; iii<steps; iii++){
                let P_pre = markovSteadyState(outgoingprobability);
                let cost_pre = costfunct(P_pre);
                let minvariation = grad_increment;
                //Calcula el gradiente sobre la n-1esfera norma 1 de Rn en una dirección
                for (const node of networkData.nodes){
                    //Variamos la probabilidad a las bifurcaciones para hallar el gradiente
                    if (node.outgoing.length<2) continue;
                    let positive_node_outidx = node.outgoing.findIndex((_,idx) => outgoingprobability[node.label][idx]<1-grad_increment);
                    for (i=0;i<node.outgoing.length;i++){
                        if (i==positive_node_outidx) continue;
                        //Para cada bifurcación calculamos el beneficio de cambiarla 
                        if (outgoingprobability[node.label][i]-grad_increment >= 0){
                            outgoingprobability[node.label][positive_node_outidx]=outgoingprobability[node.label][positive_node_outidx]+grad_increment;
                            outgoingprobability[node.label][i]=outgoingprobability[node.label][i]-grad_increment;
                            let P_grad = markovSteadyState(outgoingprobability);
                            let cost_grad = costfunct(P_grad);
                            let difgrad = (cost_grad-cost_pre);
                            //Aumenta el coste por cost_grad-cost_pre aumentar la probabilidad de ir hacia positive_node_id frente a node.outgoing[i]
                            //Lo siguiente guarda la dirección del gradiente (aumento de coste)
                            gradient[node.label][positive_node_outidx] += difgrad;
                            gradient[node.label][i] -= difgrad;
                            // Restauramos la probabilidad original
                            outgoingprobability[node.label][positive_node_outidx]=outgoingprobability[node.label][positive_node_outidx]-grad_increment;
                            outgoingprobability[node.label][i]=outgoingprobability[node.label][i]+grad_increment;
                        } else{
                            let neg_variation = Math.min(grad_increment,outgoingprobability[node.label][positive_node_outidx]);
                            if (neg_variation!=0){
                                if (minvariation > neg_variation) {
                                    minvariation = neg_variation;
                                }
                                outgoingprobability[node.label][positive_node_outidx]=outgoingprobability[node.label][positive_node_outidx]-neg_variation;
                                outgoingprobability[node.label][i]=outgoingprobability[node.label][i]+neg_variation;
                                let P_grad = markovSteadyState(outgoingprobability);
                                let cost_grad = costfunct(P_grad);
                                let difgrad = (cost_grad-cost_pre);
                                //Aumenta el coste por cost_grad-cost_pre aumentar la probabilidad de ir hacia node.outgoing[i] frente a positive_node_id
                                //Lo siguiente guarda la dirección del gradiente (aumento de coste)
                                gradient[node.label][positive_node_outidx] -= difgrad;
                                gradient[node.label][i] += difgrad;
                                // Restauramos la probabilidad original
                                outgoingprobability[node.label][positive_node_outidx]=outgoingprobability[node.label][positive_node_outidx]+neg_variation;
                                outgoingprobability[node.label][i]=outgoingprobability[node.label][i]-neg_variation;
                            }
                        }
                    }
                }
                let Norm = maxAbsValue(gradient)/minvariation;
                if (Norm==0){
                    console.warn("Gradiente nulo - Red estacionaria encontrada");
                    break;
                }

                for (const node of networkData.nodes){
                    if (node.outgoing.length<2) continue;
                    //RESTAMOS el gradiente para minimizar el coste
                    outgoingprobability[node.label] = node.outgoing.map((_,i) => { 
                        let newProbraw = outgoingprobability[node.label][i] - gradient[node.label][i]/Norm;
                        return newProbraw < 0 ? 0 : newProbraw;
                    });
                    const sum = outgoingprobability[node.label].reduce((a, b) => a + b, 0);
                    // Normalizamos para que la suma sea 1
                    outgoingprobability[node.label] = outgoingprobability[node.label].map(v => v / sum);
                }
            }
            
            candidates.push([outgoingprobability,markovSteadyState(outgoingprobability)]);
        }
        //Continene el objeto de probabilidades de bifurcación del sistema y su régimen estático aproximado
        return candidates
    }

    // Recordar que aquí stations es un array
    function calculateBussyStationName(stations,node_densities) {
        let StationDensities = {};
        for (const station of stations){
            StationDensities[station.name] = station.platforms.reduce((acc,node) => acc + node_densities[node.label],0);
        }
        //Vamos a utilizar ahora esta información para crear un grafo de estaciones en que las estaciones con alta densidad gravitan al centro del dibujo 
        let max = 0;
        let I = 0;
        stations.forEach((station,idx) => {
            if (StationDensities[station.name] > max){
                max = StationDensities[station.name];
                I = idx;
            }
        });
        //Bussiest station estará en el centro del dibujo

        return [stations[I].name,StationDensities,I,stations];
    }

    //node_densities es un objeto de frecuencias de los nodos
    // Recordar que aquí stations es un objeto 
    function calculateLinesLayout(stations,outgoingprobability,node_densities) {
        console.log("Calculando líneas de la red...")
        let lines= [];
        let stationlines = {};
        const max_density = Math.max(Object.values(node_densities));
        //Para cada estación TERMINAL calcula las líneas que salen de la misma iterando la cadena de Markov. Una línea es una cadena de estaciones con origen y final en estaciones de término y una frecuencia de paso
        for (const station of Object.values(stations)) {
            if (station.type == 'P') continue; //Type P es pasante
            let Newlines = [];
            for (const platform of station.platforms){
                Newlines.push({start : station.name, end : '', stops : [station], lastplatform : platform, frec : node_densities[platform.label], step : 0})
            }
            while (Newlines.length > 0){
                const Newline = Newlines.shift(); //CAMBIAR, LA FREC MIN NO ES 1 
                if (Newline.frec< max_density/highesttolowestfrecratio || Newline.step >= maxlinelength) continue;
                let newfrecvec = [];
                let resto = 0;
                let goodconnections=0;
                for(let j=0;j<Newline.lastplatform.outgoing.length;j++){
                    const newfrec = Newline.frec*outgoingprobability[Newline.lastplatform.label][j];
                    if (newfrec<max_density/highesttolowestfrecratio){
                        resto+=newfrec;
                    } else{
                        goodconnections++;
                        newfrecvec[j]=newfrec;
                    }
                }
                //Eliminamos las conexiones de frecuencia ínfima si hay de frecuencia normal, si no hay de frecuencia normal descarta la línea
                if (goodconnections>0){
                    let ration = resto/goodconnections;
                    for (let j=0;j<newfrecvec.length;j++){
                        if (newfrecvec[j]){
                            let newstops = [...Newline.stops];
                            newstops.push(stations[networkData.objnodes[Newline.lastplatform.outgoing[j]].station]);
                            let line = {start : Newline.start, end : '', stops : newstops, lastplatform : networkData.objnodes[Newline.lastplatform.outgoing[j]], frec : newfrecvec[j]+ration, step : Newline.step+1};
                            if (networkData.stations[line.lastplatform.station].type != 'P'){
                                line.end = line.lastplatform.station;
                                newstops.forEach((sstation,idx) => {
                                    const lineObject = {number : lines.length};//Índice en lines de la nueva línea
                                    lineObject.nextStop = newstops[idx+1] ? newstops[idx+1] : null;
                                    if (stationlines[sstation.name]){
                                        stationlines[sstation.name].push(lineObject)
                                    } else{
                                        stationlines[sstation.name] = [lineObject]
                                    }
                                })
                                console.log(lines.length)
                                lines.push(line);
                                console.log(lines.length) 
                                console.log(lines)
                                console.log("Nueva línea: ",line);
                                console.log(lines.length)
                            } else{
                                //Si es pasante, añadimos la línea a Newlines para seguir explorando
                                Newlines.push(line);
                            }
                        }
                    }
                } 
            }
        }
        return [stations,lines,stationlines];
    }

    function simulate() {
        if (!networkData.nodes || networkData.nodes.length === 0) {
            alert("Primero debe crear una red ferroviaria");
            return;
        }

        markovModels = train_model();
        if (markovModels.length === 0) return;

        currentModelIndex = 0;
        drawModels();
    }

    function drawModels() {
        if (!resultsCanvasManager) return;

        // Detener animación previa si existe
        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
            animationFrameId = null;
        }

        // Limpiar y preparar el canvas
        resultsCanvasManager.applyTransform();
        resultsCanvasManager.ctx.clearRect(0, 0, 
            resultsCanvasManager.canvas.width, 
            resultsCanvasManager.canvas.height);
        
        // Dibujar todos los modelos en miniatura
        drawMiniatureModels();
        
        // Dibujar modelo seleccionado en grande
        //drawSelectedModel();

        // Solo necesitamos dibujar una vez
        resultsCanvasManager.startAnimation();
    }

    function drawMiniatureModels() {
        const ctx = resultsCanvasManager.ctx;
        const scale = resultsCanvasManager.scale;
        const canvas = resultsCanvasManager.canvas;
        const modelWidth = canvas.width / markovModels.length;
        
        markovModels.forEach((model, index) => {
            if (!model.max_density) {
                model.max_density = Math.max(...Object.values(model[1]));
            }
            if (!model.bussy) {
                model.bussy = calculateBussyStationName(
                    Object.values(networkData.stations),
                    model[1]
                );
            }
            const BussiestStation = model.bussy[0]; 
            const StationDensities = model.bussy[1];
            if (!model.lines) {
                // Bussiest station, por razones de renderizado, se trata como una estación terminal cuando las terminales no tienen frecuencias
                if (networkData.stations[BussiestStation].type != 'T' && Terminals.every(station => networkData.stations[station].platforms.every(platform => {
                    if (model[1][platform.label] <= model.max_density/highesttolowestfrecratio){
                        return true;
                    } else{
                        return false;
                    }}))){
                    networkData.stations[BussiestStation].type = 'T';
                }
                model.lines = calculateLinesLayout(
                    networkData.stations,
                    model[0],
                    model[1]
                )
            }

            const stations = model.lines[0];
            const lines = model.lines[1];
            const stationlines = model.lines[2];
            
            // Escalar y posicionar el modelo
            const xOffset = index * modelWidth + modelWidth/2;
            const yOffset = 50;
            const miniScale = 0.5;

            // Dibujar mapa en coordenadas cartesianas 

            const rawpositions = layout.layoutAlmostPlanarGraph(stations, lines);
            let finalpositions = {};
            let colormap = [];

            
            if (!model.seen) {

                // Obtengo los colores de las líneas por medio de una función auxiliar

                // Queremos R^2+G^2+B^2 = 256^2, podemos para cada triplete x+y+z=256 realizar una proyección trazando líneas desde el origen a la esfera 
                // multiplicando por 256/(sqrt(x^2+y^2+z^2)). Porque podemos sobre el triángulo x+y+z=256 realizar un camino aleatorio por el método
                // por el cual se crea el fractal de Sierpinski dando lugar a colores aleatorios pero asegurandonos de que no sale el blanco/gris. 

                const vertices = [[256, 0, 0], [0, 256, 0], [0, 0, 256]]
                let point = [0, 128, 128]; // Empezamos con cian
                let previousvertex = 0;
                let norm = Math.sqrt(point[0]**2 + point[1]**2 + point[2]**2);
                colormap = [point.map(c => c/norm*256)];
                for (let i = 0; i < lines.length; i++) {   
                    //Escojemos un vértice aleatorio
                    let random = Math.floor(Math.random() * vertices.length);
                    while (previousvertex == random){
                        // Evitamos elegir el mismo vértice que el anterior
                        random = Math.floor(Math.random() * vertices.length);
                    }
                    const vertex = vertices[random];
                    //El siguiente punto está a 2/3 del camino hacia el vértice elegido
                    point = point.map((c, idx) => (c + 2*vertex[idx]) / 3);
                    norm = Math.sqrt(point[0]**2 + point[1]**2 + point[2]**2);
                    colormap.push(point.map(c => c/norm*256));
                }

                // Recolocamos las estaciones sobre una cuadrícula si no lo hemos visistado antes

                let Cuadricula = {};
                Cuadricula[JSON.stringify([0,0])] = BussiestStation;
                finalpositions[BussiestStation] = {x:0,y:0};
                let visited = new Set();
                let queue = [{name : BussiestStation, x : 0, y : 0}];
                while (queue.length > 0){
                    const station = queue.shift();
                    visited.add(station.name)
                    for (lineObject of stationlines[station.name]){
                        const nextStop = lineObject.nextStop;
                        const prevStop = lineObject.prevStop;
                        if (nextStop ? !(visited.has(nextStop.name)) : false){
                            visited.add(nextStop.name)
                            let dx = rawpositions[nextStop.name].x-rawpositions[station.name].x;
                            let dy = rawpositions[nextStop.name].y-rawpositions[station.name].y;
                            //Realiza un producto escalar con cada uno de los vectores unitarios (1,0), (0,1), s*(1,1)(s>1/sqrt(2) No unitario para favorecer diagramas diagonales) para decidir en qué dirección poner la estación
                            let direction = (dx^2 > dy^2) ? ((1/1.5)*(dx^2+dy^2)>dx^2) ? [1,1] : [1,0] : ((1/1.2)*(dx^2+dy^2)>dy^2) ? [1,1] : [0,1];
                            direction[0] = direction[0]*Math.sign(dx);
                            direction[1] = direction[1]*Math.sign(dy);
                            let normal = [direction[1],-direction[0]];
                            let tryposition = [station.x+direction[0],station.y+direction[1]]
                            if (Cuadricula[JSON.stringify(tryposition)]){
                                let coinflip = Math.random()<0.5 ? 1 : -1
                                normal[0] = normal[0]*coinflip;
                                normal[1] = normal[1]*coinflip;
                                tryposition = [tryposition[0]+normal[0],tryposition[1]+normal[1]];
                                while (Cuadricula[JSON.stringify(tryposition)]){
                                    tryposition = [tryposition[0]+direction[0],tryposition[1]+direction[1]];
                                }
                                Cuadricula[JSON.stringify(tryposition)] = nextStop.name;
                                finalpositions[nextStop.name] = {x:gridlength*tryposition[0],y:gridlength*tryposition[1]};
                                queue.push({name : nextStop.name, x:tryposition[0], y:tryposition[1]})
                            } else{
                                Cuadricula[JSON.stringify(tryposition)] = nextStop.name;
                                finalpositions[nextStop.name] = {x:gridlength*tryposition[0],y:gridlength*tryposition[1]};
                                queue.push({name : nextStop.name, x:tryposition[0], y:tryposition[1]})
                            }
                        }
                        if (prevStop ? !(visited.has(prevStop.name)) : false){
                            visited.add(prevStop.name)
                            let dx = rawpositions[station.name].x-rawpositions[prevStop.name].x;
                            let dy = rawpositions[station.name].y-rawpositions[prevStop.name].y;
                            //Realiza un producto escalar con cada uno de los vectores unitarios (1,0), (0,1), s*(1,1)(s>1/sqrt(2) No unitario para favorecer diagramas diagonales) para decidir en qué dirección poner la estación
                            let direction = (dx^2 > dy^2) ? ((1/1.5)*(dx^2+dy^2)>dx^2) ? [1,1] : [1,0] : ((1/1.2)*(dx^2+dy^2)>dy^2) ? [1,1] : [0,1];
                            direction[0] = direction[0]*Math.sign(dx);
                            direction[1] = direction[1]*Math.sign(dy);
                            let normal = [direction[1],-direction[0]];
                            let tryposition = [station.x+direction[0],station.y+direction[1]]
                            if (Cuadricula[JSON.stringify(tryposition)]){
                                let coinflip = Math.random()<0.5 ? 1 : -1
                                normal[0] = normal[0]*coinflip;
                                normal[1] = normal[1]*coinflip;
                                tryposition = [tryposition[0]+normal[0],tryposition[1]+normal[1]];
                                while (Cuadricula[JSON.stringify(tryposition)]){
                                    tryposition = [tryposition[0]+direction[0],tryposition[1]+direction[1]];
                                }
                                Cuadricula[JSON.stringify(tryposition)] = prevStop.name;
                                finalpositions[prevStop.name] = {x:gridlength*tryposition[0],y:gridlength*tryposition[1]};
                                queue.push({name : prevStop.name, x:tryposition[0], y:tryposition[1]})
                            } else{
                                Cuadricula[JSON.stringify(tryposition)] = prevStop.name;
                                finalpositions[prevStop.name] = {x:gridlength*tryposition[0],y:gridlength*tryposition[1]};
                                queue.push({name : prevStop.name, x:tryposition[0], y:tryposition[1]})
                            }
                        }
                    }            
                }
                model.seen = true;
                model.finalpositions = rawpositions;
                model.colormap = colormap;
            } else{
                finalpositions = model.finalpositions;
                colormap = model.colormap;
            }

            //Finalmente dibujamos en el canvas las líneas 

            ctx.save();
            ctx.strokeStyle = index === currentModelIndex ? '#ff0000' : '#888888';
            ctx.lineWidth = linewidth;
            //Guardamos en este objeto cuantas lineas en cada direccion salen de cada estacion para a posteriori dibujar sendas estaciones
            let diridxs = {};

            //Dibujo líneas
            Object.keys(finalpositions).forEach((stationName)=>{
                let diridx={hor:1,ver:1,diag:1,cros:1,Nhor:1,Nver:1,Ndiag:1,Ncros:1};
                if (!stationlines[stationName]) return;
                for (lineObject of stationlines[stationName]){
                    if (!lineObject.nextStop) continue;
                    const nextStop = lineObject.nextStop.name;
                    ctx.strokeStyle = `rgb(${colormap[lineObject.number][0]}, ${colormap[lineObject.number][1]}, ${colormap[lineObject.number][2]})`;
                    ctx.beginPath();
                    //Vertical
                    if (finalpositions[stationName].x==finalpositions[nextStop].x){
                        if (finalpositions[stationName].y<finalpositions[nextStop].y){
                            ctx.moveTo(
                                xOffset + (diridx.ver*linewidth + finalpositions[stationName].x) * miniScale,
                                yOffset + (linewidth + finalpositions[stationName].y) * miniScale
                            );
                            ctx.lineTo(
                                xOffset + (diridx.ver*linewidth + finalpositions[nextStop].x) * miniScale,
                                yOffset + (linewidth + finalpositions[nextStop].y) * miniScale
                            );
                            ctx.stroke();
                            diridx.ver++
                        } else{
                            ctx.moveTo(
                                xOffset + (-diridx.Nver*linewidth + finalpositions[stationName].x) * miniScale,
                                yOffset + (linewidth + finalpositions[stationName].y) * miniScale
                            );
                            ctx.lineTo(
                                xOffset + (-diridx.Nver*linewidth + finalpositions[nextStop].x) * miniScale,
                                yOffset + (linewidth + finalpositions[nextStop].y) * miniScale
                            );
                            ctx.stroke();
                            diridx.Nver++
                        }
                    //Horizontal
                    } else if (finalpositions[stationName].y==finalpositions[nextStop].y){
                        if (finalpositions[stationName].x<finalpositions[nextStop].x){
                            ctx.moveTo(
                                xOffset + (linewidth + finalpositions[stationName].x) * miniScale,
                                yOffset + (-diridx.hor*linewidth + finalpositions[stationName].y) * miniScale
                            );
                            ctx.lineTo(
                                xOffset + (linewidth + finalpositions[nextStop].x) * miniScale,
                                yOffset + (-diridx.hor*linewidth + finalpositions[nextStop].y) * miniScale
                            );
                            ctx.stroke();
                            diridx.hor++
                        } else{
                            ctx.moveTo(
                                xOffset + (linewidth + finalpositions[stationName].x) * miniScale,
                                yOffset + (diridx.Nhor*linewidth + finalpositions[stationName].y) * miniScale
                            );
                            ctx.lineTo(
                                xOffset + (linewidth + finalpositions[nextStop].x) * miniScale,
                                yOffset + (diridx.Nhor*linewidth + finalpositions[nextStop].y) * miniScale
                            );
                            ctx.stroke();
                            diridx.Nhor++
                        }
                    //Diagonales
                    } else {
                        let slope = (finalpositions[nextStop].y - finalpositions[stationName].y)/(finalpositions[nextStop].x - finalpositions[stationName].x);
                        if (slope<0){
                            if (finalpositions[stationName].x<finalpositions[nextStop].x){
                                ctx.moveTo(
                                    xOffset + (-diridx.cros*linewidth + finalpositions[stationName].x) * miniScale,
                                    yOffset + (-diridx.cros*linewidth + finalpositions[stationName].y) * miniScale
                                );
                                ctx.lineTo(
                                    xOffset + (-diridx.cros*linewidth + diridx.hor*finalpositions[nextStop].x) * miniScale,
                                    yOffset + (-diridx.cros*linewidth + finalpositions[nextStop].y) * miniScale
                                );
                                ctx.stroke();
                                diridx.cros++
                            } else{
                                ctx.moveTo(
                                    xOffset + (diridx.Ncros*linewidth + diridx.Nhor*finalpositions[stationName].x) * miniScale,
                                    yOffset + (diridx.Ncros*linewidth + finalpositions[stationName].y) * miniScale
                                );
                                ctx.lineTo(
                                    xOffset + (diridx.Ncros*linewidth + diridx.Nhor*finalpositions[nextStop].x) * miniScale,
                                    yOffset + (diridx.Ncros*linewidth + finalpositions[nextStop].y) * miniScale
                                );
                                ctx.stroke();
                                diridx.Ncros++
                            }
                        } else{
                            if (finalpositions[stationName].x<finalpositions[nextStop].x){
                                ctx.moveTo(
                                    xOffset + (diridx.diag*linewidth + finalpositions[stationName].x) * miniScale,
                                    yOffset + (-diridx.diag*linewidth + finalpositions[stationName].y) * miniScale
                                );
                                ctx.lineTo(
                                    xOffset + (diridx.diag*linewidth + diridx.hor*finalpositions[nextStop].x) * miniScale,
                                    yOffset + (-diridx.diag*linewidth + finalpositions[nextStop].y) * miniScale
                                );
                                ctx.stroke();
                                diridx.diag++
                            } else{
                                ctx.moveTo(
                                    xOffset + (-diridx.Ndiag*linewidth + diridx.Nhor*finalpositions[stationName].x) * miniScale,
                                    yOffset + (diridx.Ndiag*linewidth + finalpositions[stationName].y) * miniScale
                                );
                                ctx.lineTo(
                                    xOffset + (-diridx.Ndiag*linewidth + diridx.Nhor*finalpositions[nextStop].x) * miniScale,
                                    yOffset + (diridx.Ndiag*linewidth + finalpositions[nextStop].y) * miniScale
                                );
                                ctx.stroke();
                                diridx.Ndiag++
                            }
                        }
                        
                    }
                }
                diridxs[stationName] = diridx;
            });

            //Dibujo estaciones
        });
    }

    function drawSelectedModel() {
        if (currentModelIndex >= markovModels.length) return;
        
    }
    
    function markovSteadyState(outgoingprobability, tolerance = 1e-6, maxIterations = 100, range=10) {
        // nodes es un array de node.label
        const nodes = Object.keys(outgoingprobability);
        let nodesmap = {};
        nodes.forEach((label, i) => {
            nodesmap[label] = i;
        });
        const n = nodes.length;
        
        let v = new Array(n).fill(1/n);

        for (let iter = 0; iter < maxIterations; iter++) {
            let vNew = new Array(n).fill(0);
            nodes.forEach((label, i) => {
                // Aumentamos la probabilidad de los nodos a los que se dirige
                const outgoing = outgoingprobability[label];
                if (v[i] != 0){ // Si el nodo no tiene probabilidad, no afecta a los demás
                    outgoing.forEach((prob, j) => {
                        if (prob !== 0) {
                            vNew[nodesmap[networkData.nodes[i].outgoing[j]]] += prob * v[i];
                        }
                    });   
                }
            });

            //Normalizamos

            let sum = vNew.reduce((acc,v)=>acc+v,0)

            vNew = vNew.map(v=>v/sum)

            // Verificar convergencia
            let error = 0;
            for (let i = 0; i < n; i++) {
                error += Math.abs(vNew[i] - v[i]);
            }

            if (error < tolerance) {
                let resultobject = {};
                nodes.forEach((label, i) => {
                    resultobject[label] = vNew[i];
                });
                return resultobject; // Retorna el vector estacionario
            }

            v = vNew;
        }
        
        // Acumular los siguientes range vectores
        let sumV = new Array(v.length).fill(0);
        for (let iter = 0; iter < range; iter++) {
            let vNew = new Array(n).fill(0);
            nodes.forEach((label, i) => {
                // Aumentamos la probabilidad de los nodos a los que se dirige
                const outgoing = outgoingprobability[label];
                if (v[i] != 0){; // Si el nodo no tiene probabilidad, no afecta a los demás
                    outgoing.forEach((prob, j) => {
                        if (prob !== 0) {
                            vNew[nodesmap[networkData.nodes[i].outgoing[j]]] += prob * v[i];
                        }
                    });   
                }
            });

            //Normalizamos

            let sum = vNew.reduce((acc,v)=>acc+v,0)

            vNew = vNew.map(v=>v/sum);

            // Acumulamos el vector nuevo
            sumV = sumV.map((val, idx) => val + vNew[idx]);

            v = vNew;
        }
        // Promedio
        let result = sumV.map(v => v / range);
        let resultobject = {};
        nodes.forEach((label, i) => {
            resultobject[label] = result[i];
        });
        return resultobject; 
    }

    function maxAbsValue(outgoingnodeobject) {
        let max = 0;
        Object.keys(outgoingnodeobject).forEach(label => {
            for (let i=0;i<networkData.objnodes[label].outgoing.length;i++){
                if (Math.abs(outgoingnodeobject[label][i]) > max) {
                    max = Math.abs(outgoingnodeobject[label][i]);
                }
            }
        });
        return max;
    }

    return {
        init,
        FrecCond,
        maxFrecCond,
        deletFrecCond,
        deletAllFrecCond,
        simulate,
        getNodeFrequencies,
        createFrequencyDisplay,
        updateFrequencyDisplay,
        TerminalFrecCond,
        resetTerminalFrec,
        fillTerminalFrec,
        truncar,
        train_model,
        drawMiniatureModels
    };
})();