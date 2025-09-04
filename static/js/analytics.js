document.addEventListener('DOMContentLoaded', () => {
    console.log("Analytics script loaded");
    
    const eventQueue = [];
    const BATCH_SIZE = 10;
    const FLUSH_INTERVAL = 3000; 
    let lastMouseTime = 0;
    const MOUSE_DEBOUNCE = 50; 
    

    const dwellTracker = {
        lastPosition: null,
        startTime: null,
        threshold: 500,
        minDistance: 5,
        events: []
    };


    console.log("Initializing heatmap...");
    const heatmapContainer = document.getElementById('heatmapContainer');
    
    if (!heatmapContainer) {
        console.error("Heatmap container not found!");
        return;
    }
    
    const heatmapInstance = h337.create({
        container: heatmapContainer,
        radius: 40, 
        maxOpacity: 0.6, 
        minOpacity: 0.1,
        blur: 0.9, 
        gradient: {
            0.1: 'blue',
            0.3: 'cyan',
            0.5: 'lime',
            0.7: 'yellow',
            1.0: 'red'
        }
    });
    
    console.log("Heatmap initialized successfully");

    const sendData = async () => {
        if (eventQueue.length === 0) return;
        
        const dataToSend = [...eventQueue];
        eventQueue.length = 0; 

        try {
            const response = await fetch('/api/capture', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    page_path: window.location.pathname,
                    events: dataToSend
                }),
            });

            if (!response.ok) {
                console.error('Failed to send data to server.');
            }
        } catch (error) {
            console.error('Network error:', error);
        }
    };


    const trackDwellTime = (x, y) => {
        const now = Date.now();
        const position = { x, y, time: now };
        

        if (dwellTracker.lastPosition && 
            Math.abs(dwellTracker.lastPosition.x - x) < dwellTracker.minDistance &&
            Math.abs(dwellTracker.lastPosition.y - y) < dwellTracker.minDistance) {
            

            if (!dwellTracker.startTime) {
                dwellTracker.startTime = dwellTracker.lastPosition.time;
            }
            
            const dwellDuration = now - dwellTracker.startTime;
            

            if (dwellDuration >= dwellTracker.threshold) {
                const intensity = Math.min(1, dwellDuration / 3000);
                
                eventQueue.push({
                    type: 'dwell',
                    x: x,
                    y: y,
                    duration: dwellDuration,
                    intensity: intensity
                });
                

                heatmapInstance.addData({
                    x: x,
                    y: y,
                    value: intensity,
                    radius: 60 
                });
                

                dwellTracker.startTime = null;
            }
        } else {

            dwellTracker.startTime = null;
        }
        
        dwellTracker.lastPosition = position;
    };

    document.addEventListener('click', (event) => {
        const clickData = {
            type: 'click',
            x: event.clientX,
            y: event.clientY,
            intensity: 1.0
        };
        
        eventQueue.push(clickData);
        

        heatmapInstance.addData({
            x: event.clientX,
            y: event.clientY,
            value: 1.0,
            radius: 35 
        });
        
        if (eventQueue.length >= BATCH_SIZE) {
            sendData();
        }
    });

    let lastMouseEvent = null;
    let movementHistory = [];
    const MAX_HISTORY = 5;
    
    function calculateMovementIntensity(event) {
        const now = Date.now();
        let intensity = 0.3;
        
        if (lastMouseEvent) {
            const timeDiff = now - lastMouseEvent.time;
            const distance = Math.sqrt(
                Math.pow(event.clientX - lastMouseEvent.x, 2) + 
                Math.pow(event.clientY - lastMouseEvent.y, 2)
            );
            

            if (timeDiff > 0 && distance > 0) {
                const speed = distance / timeDiff;
                intensity = Math.min(0.8, 0.5 / (speed + 0.1));
            }
        }
        
        lastMouseEvent = {
            x: event.clientX,
            y: event.clientY,
            time: now
        };
        

        movementHistory.push({
            x: event.clientX,
            y: event.clientY,
            intensity: intensity,
            time: now
        });
        

        if (movementHistory.length > MAX_HISTORY) {
            movementHistory.shift();
        }
        
        return intensity;
    }

    document.addEventListener('mousemove', (event) => {
        const currentTime = Date.now();
        if (currentTime - lastMouseTime > MOUSE_DEBOUNCE) {

            const movementIntensity = calculateMovementIntensity(event);
            
            eventQueue.push({
                type: 'mousemove',
                x: event.clientX,
                y: event.clientY,
                intensity: movementIntensity
            });
            

            movementHistory.forEach((point, index) => {

                const ageFactor = 1 - (index / movementHistory.length);
                const value = movementIntensity * 0.3 * ageFactor;
                
                heatmapInstance.addData({
                    x: point.x,
                    y: point.y,
                    value: value,
                    radius: 25 + (15 * ageFactor) 
                });
            });
            

            trackDwellTime(event.clientX, event.clientY);
            
            lastMouseTime = currentTime;
        }
    });

    let isScrolling;
    document.addEventListener('scroll', (event) => {
        clearTimeout(isScrolling);
        isScrolling = setTimeout(() => {
            eventQueue.push({
                type: 'scroll',
                x: window.scrollX,
                y: window.scrollY,
                intensity: 0.5
            });
            if (eventQueue.length >= BATCH_SIZE) {
                sendData();
            }
        }, 100);
    }, true);

    setInterval(sendData, FLUSH_INTERVAL);

    const updateHeatmap = async () => {
        try {
            const response = await fetch('/api/heatmap_data?page_path=' + window.location.pathname);
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            
            const data = await response.json();
            
            heatmapInstance.setData({
                max: 1,
                data: []
            });
            

            const maxValue = data.length > 0 ? Math.max(...data.map(point => point.value || point.intensity || 1)) : 1;
            
            const points = data.map(point => ({
                x: point.x,
                y: point.y,
                value: point.value || point.intensity || 0.5
            }));

            heatmapInstance.setData({ 
                max: maxValue, 
                data: points,
                min: 0
            });
            
            console.log("Heatmap updated with", points.length, "points");
        } catch (error) {
            console.error('Failed to fetch heatmap data:', error);
        }
    };

    setInterval(updateHeatmap, 5000);

    setTimeout(updateHeatmap, 1000);
    

    const debugPanel = document.createElement('div');
    debugPanel.className = 'debug-panel';
    debugPanel.innerHTML = 'Heatmap Active';
    document.body.appendChild(debugPanel);
    
    console.log("UX Analytics initialized successfully");
});





document.getElementById('demo-btn')?.addEventListener('click', function() {

    for (let i = 0; i < 10; i++) {
        setTimeout(() => {
            heatmapInstance.addData({
                x: Math.random() * window.innerWidth,
                y: Math.random() * window.innerHeight,
                value: 0.7,
                radius: 50
            });
        }, i * 100);
    }
    

    const demoPanel = document.createElement('div');
    demoPanel.className = 'debug-panel';
    demoPanel.innerHTML = 'Demo activated! Interact with the page to see heatmaps.';
    demoPanel.style.backgroundColor = 'rgba(67, 97, 238, 0.8)';
    document.body.appendChild(demoPanel);
    
    setTimeout(() => {
        document.body.removeChild(demoPanel);
    }, 3000);
});

console.log("UX Analytics initialized successfully");