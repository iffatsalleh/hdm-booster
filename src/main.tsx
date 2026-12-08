import { render } from 'preact';
import './styles.css';
import { App } from './app';
import { captureInstallPrompt } from './lib/install';

captureInstallPrompt();

render(<App />, document.getElementById('app')!);
