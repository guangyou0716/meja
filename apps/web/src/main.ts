import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { StallApp, stallIdFromSearch } from './app/stall/stall-app';

// `?stall=<id>` opens that stall's screen; everything else is the customer screen. They are
// separate roots so a stall tab never creates (and never saves over) the customer's cart.
const root = stallIdFromSearch(location.search) === null ? App : StallApp;

// A failed start has no screen to show it on; the console is the only place left.
// eslint-disable-next-line no-console
bootstrapApplication(root, appConfig).catch((err) => console.error(err));
