import dotenv from 'dotenv';
import dns from 'dns';
dns.setServers(['8.8.8.8', '8.8.4.4']);
dotenv.config();

import mongoose from 'mongoose';
import express from 'express';

const app = express();
const PORT = 3000;

app.use(express.json());

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected successfully'))
  .catch((err) => console.error('MongoDB connection error:', err));

app.get('/', (req, res) => {
  res.send('AskPDF backend is alive!');
});

app.get('/api/pdfs', (req, res) => {
  res.json([
    { id: 1, filename: 'resume.pdf' },
    { id: 2, filename: 'notes.pdf' },
  ]);
});

app.post('/api/pdfs', (req, res) => {
  if (!req.body || !req.body.pdf) {
    return res
      .status(400)
      .json({ error: 'Missing "pdf" field in request body' });
  }

  console.log('Received:', req.body);
  res.status(201).json({ message: 'PDF received', data: req.body });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
