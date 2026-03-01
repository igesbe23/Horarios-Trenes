const eventBus = (function() {
    const events = {};

    function subscribe(eventName, callback) {
        if (!events[eventName]) {
            events[eventName] = [];
        }
        events[eventName].push(callback);
    }

    function publish(eventName, data) {
        if (events[eventName]) {
            events[eventName].forEach(callback => {
                callback(data);
            });
        }
    }

    return {
        subscribe,
        publish
    };
})();