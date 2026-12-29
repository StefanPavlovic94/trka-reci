import { render } from 'preact';
import { App } from './app/App';
import { ServicesContext, type AppServices } from './app/services';

// The only place where concrete adapters are created (architecture §3); none exist yet.
const services: AppServices = {};

const root = document.getElementById('app');
if (root) {
  render(
    <ServicesContext.Provider value={services}>
      <App />
    </ServicesContext.Provider>,
    root,
  );
}
