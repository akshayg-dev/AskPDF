import dotenv from 'dotenv';
import dns from 'dns';
dns.setServers(['8.8.8.8', '8.8.4.4']);
dotenv.config();

import express from 'express';
import mongoose from 'mongoose';
import pdfRoutes from './routes/pdfRoutes.js';
import { error } from 'console';

const app = express();
const PORT = 3000;

app.use(express.json());

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('MongoDB connection error:', err));

app.use('/api/pdfs', pdfRoutes);

app.get('/', (req, res) => {
  res.send('AskPDF backend is alive!');
});

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(400).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
