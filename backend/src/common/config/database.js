import mongoose from 'mongoose';
import { config } from './env.js';

let connectionListenersRegistered = false;

const registerConnectionListeners = () => {
  if (connectionListenersRegistered) return;

  mongoose.connection.on('connected', () => console.info('MongoDB connected'));
  mongoose.connection.on('reconnected', () => console.info('MongoDB reconnected'));
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
  mongoose.connection.on('error', (error) => console.error('MongoDB connection error:', error.name, error.code || ''));
  connectionListenersRegistered = true;
};

export const connectDatabase = async () => {
  registerConnectionListeners();

  try {
    await mongoose.connect(config.mongoUri);
  } catch (error) {
    console.error('MongoDB initial connection failed:', error.name, error.code || '');
    throw error;
  }
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
