import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

test('renders the ZenoWell partner pulse dashboard', () => {
  render(<App />);

  expect(screen.getByText('ZenoWell')).toBeInTheDocument();
  expect(screen.getByText('Partner Pulse Link')).toBeInTheDocument();
  expect(screen.getByLabelText('Partner heartbeat waveform')).toBeInTheDocument();
  expect(screen.getByText('Subscription log')).toBeInTheDocument();
});

test('lets the user pause and resume partner subscription', () => {
  render(<App />);

  const subscriptionButton = screen.getByRole('button', { name: /Subscribed/i });
  fireEvent.click(subscriptionButton);

  expect(screen.getByRole('button', { name: /Resume stream/i })).toBeInTheDocument();
  expect(screen.getByText('Stream paused')).toBeInTheDocument();
});
