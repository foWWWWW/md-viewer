const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

function getMarkdownFiles(resolvedPath) {
  const mdFiles = [];

  function scanDir(dir, relativePath = '') {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      if (item.startsWith('.')) continue;
      const fullPath = path.join(dir, item);
      const relPath = path.join(relativePath, item);
      const stat = fs.statSync(fullPath);
      
      if (stat.isDirectory()) {
        scanDir(fullPath, relPath);
      } else if (item.endsWith('.md')) {
        mdFiles.push({
          name: item,
          path: fullPath,
          relativePath: relPath,
          dir: relativePath || '/'
        });
      }
    }
  }

  scanDir(resolvedPath);
  return mdFiles;
}

function getResolvedPath(targetPath) {
  if (!targetPath) {
    throw new Error('Path is required');
  }

  const resolvedPath = path.resolve(targetPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error('Path not found');
  }

  return resolvedPath;
}

function readMarkdownFile(filePath) {
  if (!filePath.toLowerCase().endsWith('.md')) {
    throw new Error('Only .md files are allowed');
  }

  return {
    content: fs.readFileSync(filePath, 'utf-8'),
    fileName: path.basename(filePath),
    file: {
      name: path.basename(filePath),
      path: filePath,
      relativePath: path.basename(filePath),
      dir: path.dirname(filePath)
    }
  };
}

// Open a directory or a single md file
app.post('/api/open', (req, res) => {
  const { targetPath } = req.body;

  try {
    const resolvedPath = getResolvedPath(targetPath);
    const stat = fs.statSync(resolvedPath);

    if (stat.isDirectory()) {
      return res.json({
        type: 'directory',
        files: getMarkdownFiles(resolvedPath),
        basePath: resolvedPath
      });
    }

    if (!stat.isFile()) {
      return res.status(400).json({ error: 'Path must be a directory or .md file' });
    }

    return res.json({
      type: 'file',
      ...readMarkdownFile(resolvedPath)
    });
  } catch (error) {
    const status = error.message === 'Path not found' ? 404 : 400;
    return res.status(status).json({ error: error.message });
  }
});

// Get all md files in a directory (recursive)
app.post('/api/list', (req, res) => {
  const { dirPath } = req.body;

  try {
    const resolvedPath = getResolvedPath(dirPath);
    const stat = fs.statSync(resolvedPath);

    if (!stat.isDirectory()) {
      return res.status(400).json({ error: 'Path is not a directory' });
    }

    return res.json({ files: getMarkdownFiles(resolvedPath), basePath: resolvedPath });
  } catch (error) {
    const status = error.message === 'Path not found' ? 404 : 400;
    return res.status(status).json({ error: error.message });
  }
});

// Read a specific md file
app.post('/api/read', (req, res) => {
  const { filePath } = req.body;

  if (!filePath) {
    return res.status(400).json({ error: 'filePath is required' });
  }

  try {
    const resolvedPath = getResolvedPath(filePath);
    const stat = fs.statSync(resolvedPath);

    if (!stat.isFile()) {
      return res.status(400).json({ error: 'Path is not a file' });
    }

    return res.json(readMarkdownFile(resolvedPath));
  } catch (error) {
    const status = error.message === 'Path not found' ? 404 : 400;
    return res.status(status).json({ error: error.message });
  }
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
