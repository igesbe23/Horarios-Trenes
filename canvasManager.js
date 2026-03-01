class CanvasManager {
    constructor(canvasId, containerId) {
        // Variables para zoom y arrastre
        this.scale = 1;
        this.targetScale = 1;
        this.panX = 0;
        this.panY = 0;
        this.targetPanX = 0;
        this.targetPanY = 0;
        this.isDragging = false;
        this.lastX = 0;
        this.lastY = 0;
        this.animationId = null;
        
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.container = document.getElementById(containerId);
        
        // Callbacks para obtener el tamaño del contenido
        this.contentWidth = () => this.canvas.width;
        this.contentHeight = () => this.canvas.height;
        
        // Inicialización
        this.initCanvas();
        this.setupEventListeners();
        this.resetView();
    }
    
    initCanvas() {
        this.canvas.width = this.container.clientWidth;
        this.canvas.height = this.container.clientHeight;
    }
    
    setupEventListeners() {
        // Eventos de ratón para arrastre
        this.canvas.addEventListener('mousedown', (e) => {
            this.isDragging = true;
            this.lastX = e.clientX;
            this.lastY = e.clientY;
            this.canvas.style.cursor = 'grabbing';
        });
        
        this.canvas.addEventListener('mousemove', (e) => {
            if (this.isDragging) {
                const dx = e.clientX - this.lastX;
                const dy = e.clientY - this.lastY;
                
                this.targetPanX += dx;
                this.targetPanY += dy;
                this.constrainPan();
                
                this.lastX = e.clientX;
                this.lastY = e.clientY;
                
                this.startAnimation();
            }
        });
        
        this.canvas.addEventListener('mouseup', () => {
            this.isDragging = false;
            this.canvas.style.cursor = 'grab';
        });
        
        this.canvas.addEventListener('mouseleave', () => {
            this.isDragging = false;
            this.canvas.style.cursor = 'grab';
        });
        
        // Evento de rueda para zoom
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            
            const rect = this.canvas.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            
            // Convertir coordenadas del mouse a coordenadas del contenido
            const contentX = (mouseX - this.panX) / this.scale;
            const contentY = (mouseY - this.panY) / this.scale;
            
            const zoomIntensity = 0.1;
            const wheelDelta = e.deltaY < 0 ? 1 : -1;
            
            const newScale = this.targetScale * (1 + wheelDelta * zoomIntensity);
            
            // Limitar el zoom mínimo y máximo
            if (newScale < 0.1) return;
            if (newScale > 5) return;
            
            this.targetScale = newScale;
            
            // Calcular nueva posición para mantener el zoom centrado en el cursor
            this.targetPanX = mouseX - contentX * this.targetScale;
            this.targetPanY = mouseY - contentY * this.targetScale;
            
            this.constrainPan();
            this.startAnimation();
        });
        
        // Redimensionamiento
        window.addEventListener('resize', () => {
            this.initCanvas();
            this.resetView();
        });
    }
    
    resetView() {
        this.targetScale = 1;
        this.targetPanX = (this.canvas.width - this.contentWidth()) / 2;
        this.targetPanY = (this.canvas.height - this.contentHeight()) / 2;
        this.startAnimation();
    }
    
    constrainPan() {
        const contentW = this.contentWidth() * this.targetScale;
        const contentH = this.contentHeight() * this.targetScale;
        
        const maxPanX = this.canvas.width - 20;
        const maxPanY = this.canvas.height - 20;
        const minPanX = -contentW + 20;
        const minPanY = -contentH + 20;
        
        this.targetPanX = Math.min(maxPanX, Math.max(minPanX, this.targetPanX));
        this.targetPanY = Math.min(maxPanY, Math.max(minPanY, this.targetPanY));
    }
    
    applyTransform() {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.translate(this.panX, this.panY);
        this.ctx.scale(this.scale, this.scale);
    }
    
    animate() {
        this.scale += (this.targetScale - this.scale) * 0.2;
        this.panX += (this.targetPanX - this.panX) * 0.2;
        this.panY += (this.targetPanY - this.panY) * 0.2;
        
        this.applyTransform();
        
        // Llamar a la función de dibujo específica para este canvas
        if (this.drawCallback) {
            this.drawCallback(this.ctx, this.scale);
        }
        
        if (Math.abs(this.targetScale - this.scale) > 0.001 || 
            Math.abs(this.targetPanX - this.panX) > 0.1 || 
            Math.abs(this.targetPanY - this.panY) > 0.1) {
            this.animationId = requestAnimationFrame(() => this.animate());
        } else {
            this.animationId = null;
        }
    }
    
    startAnimation() {
        if (!this.animationId) {
            this.animationId = requestAnimationFrame(() => this.animate());
        }
    }
    
    // Métodos públicos
    getScale() {
        return this.scale;
    }
    
    setDrawCallback(callback) {
        this.drawCallback = callback;
    }
    
    setContentSizeCallbacks(widthFn, heightFn) {
        this.contentWidth = widthFn || (() => this.canvas.width);
        this.contentHeight = heightFn || (() => this.canvas.height);
    }
}

// Uso:
// Crear instancias para cada canvas
const networkCanvasManager = new CanvasManager('network', 'canvasContainer1');
const resultsCanvasManager = new CanvasManager('results', 'canvasContainer2');

// Configurar callbacks específicos para cada canvas
networkCanvasManager.setDrawCallback((ctx, scale) => {
    if (typeof railwayNetwork.draw === 'function') {
        railwayNetwork.draw(ctx, scale);
    }
});

resultsCanvasManager.setDrawCallback((ctx, scale) => {
    if (typeof simulation.draw === 'function') {
        simulation.draw(ctx, scale);
    }
});

// Opcional: configurar tamaños de contenido diferentes si es necesario
networkCanvasManager.setContentSizeCallbacks(
    () => railwayNetwork.contentWidth(),
    () => railwayNetwork.contentHeight()
);
// resultsCanvasManager.setContentSizeCallbacks(customWidthFn, customHeightFn);
