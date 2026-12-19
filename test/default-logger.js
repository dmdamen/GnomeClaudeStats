// Run by poller.test.js in a child gjs: a Poller with the default logger whose
// onUpdate throws. The test reads what the default logger wrote to stderr.
import './stryker-env.js';
import {Poller} from '../lib/poller.js';

const timer = {add: () => 1, remove: () => {}};
const poller = new Poller({
    fetch: () => Promise.resolve({v: 1}),
    onUpdate: s => {
        if (s.data)
            throw new Error('render failed');
    },
    interval: 300,
    timer,
});
await poller.start();
print(JSON.stringify({error: poller.state.error}));
