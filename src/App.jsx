import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import Vditor from 'vditor';
import 'vditor/dist/index.css';

const API_BASE = 'http://localhost:3001/api';
const HISTORY_KEY = 'md-viewer-history';

function App() {
  const [dirPath, setDirPath] = useState('');
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [toc, setToc] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyPaths, setHistoryPaths] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [editorWidth, setEditorWidth] = useState(50); // percentage
  const [isResizing, setIsResizing] = useState(false);
  const containerRef = useRef(null);
  const vditorHostRef = useRef(null);
  const vditorInstanceRef = useRef(null);
  const vditorReadyRef = useRef(false);
  const editorShadowValueRef = useRef('');

  // Resizer drag handlers
  const handleResizeStart = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = ((e.clientX - rect.left) / rect.width) * 100;
      setEditorWidth(Math.min(Math.max(newWidth, 20), 80)); // Clamp between 20-80%
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  useEffect(() => {
    if (!isEditing || !vditorHostRef.current || vditorInstanceRef.current) return;
    vditorReadyRef.current = false;
    vditorInstanceRef.current = new Vditor(vditorHostRef.current, {
      value: content,
      mode: 'ir',
      cache: { enable: false },
      height: '100%',
      counter: { enable: true },
      toolbarConfig: { pin: true },
      input(value) {
        editorShadowValueRef.current = value;
        setContent(value);
      },
      after() {
        vditorReadyRef.current = true;
        editorShadowValueRef.current = content;
      }
    });
  }, [isEditing, content]);

  useEffect(() => {
    if (!isEditing || !vditorInstanceRef.current || !vditorReadyRef.current) return;
    if (editorShadowValueRef.current === content) return;
    vditorInstanceRef.current.setValue(content);
    editorShadowValueRef.current = content;
  }, [content, isEditing]);

  useEffect(() => {
    if (isEditing) return;
    if (vditorInstanceRef.current) {
      vditorInstanceRef.current.destroy();
      vditorInstanceRef.current = null;
      vditorReadyRef.current = false;
      editorShadowValueRef.current = '';
    }
  }, [isEditing]);

  useEffect(() => {
    return () => {
      if (vditorInstanceRef.current) {
        vditorInstanceRef.current.destroy();
        vditorInstanceRef.current = null;
        vditorReadyRef.current = false;
        editorShadowValueRef.current = '';
      }
    };
  }, []);

  // Load history from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistoryPaths(JSON.parse(saved));
    } catch (e) {}
  }, []);

  // Save path to history
  const saveToHistory = (path) => {
    setHistoryPaths(prev => {
      const filtered = prev.filter(p => p !== path);
      const updated = [path, ...filtered].slice(0, 10); // Keep max 10
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  // Remove path from history
  const removeFromHistory = (path, e) => {
    e.stopPropagation();
    setHistoryPaths(prev => {
      const updated = prev.filter(p => p !== path);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  // Group files by directory
  const groupedFiles = useMemo(() => {
    const groups = {};
    files.forEach(file => {
      const dir = file.dir || '/';
      if (!groups[dir]) groups[dir] = [];
      groups[dir].push(file);
    });
    return groups;
  }, [files]);

  // Extract TOC from markdown content
  useEffect(() => {
    if (!content) {
      setToc([]);
      return;
    }
    const headings = [];
    const lines = content.split('\n');
    lines.forEach((line, index) => {
      const match = line.match(/^(#{1,6})\s+(.+)$/);
      if (match) {
        const level = match[1].length;
        const text = match[2].replace(/[*_`#]/g, '').trim();
        const id = text.toLowerCase().replace(/\s+/g, '-').replace(/[^\w\u4e00-\u9fa5-]/g, '');
        headings.push({ level, text, id, line: index });
      }
    });
    setToc(headings);
  }, [content]);

  const loadDirectory = async (targetPath = dirPath) => {
    const normalizedPath = targetPath.trim();
    if (!normalizedPath) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dirPath: normalizedPath })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFiles(data.files);
      setSelectedFile(null);
      setContent('');
      saveToHistory(normalizedPath);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadFile = async (file) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: file.path })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setContent(data.content);
      setFileName(data.fileName);
      setSelectedFile(file.path);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const scrollToHeading = (id) => {
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Drag and drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.md')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setContent(event.target.result);
        setFileName(file.name);
        setSelectedFile(null);
        setFiles([]);
      };
      reader.readAsText(file);
    } else {
      setError('请拖入 .md 文件');
    }
  };

  // Custom heading renderer to add IDs
  const HeadingRenderer = ({ level, children }) => {
    const text = React.Children.toArray(children).join('');
    const id = text.toLowerCase().replace(/\s+/g, '-').replace(/[^\w\u4e00-\u9fa5-]/g, '');
    const Tag = `h${level}`;
    return <Tag id={id}>{children}</Tag>;
  };

  return (
    <div className={`app ${isFullscreen ? 'fullscreen' : ''}`}>
      {/* Header */}
      {!isFullscreen && (
      <header className="header">
        <h1>Markdown Viewer</h1>
        <div className="path-input">
          <input
            type="text"
            value={dirPath}
            onChange={(e) => setDirPath(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadDirectory()}
            placeholder="输入文件夹路径，如: /Users/xxx/docs"
          />
          <button onClick={loadDirectory} disabled={loading}>
            {loading ? '加载中...' : '加载'}
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        {historyPaths.length > 0 && (
          <div className="history">
            <span className="history-label">历史:</span>
            {historyPaths.map(path => (
              <span
                key={path}
                className="history-item"
                onClick={() => {
                  setDirPath(path);
                  loadDirectory(path);
                }}
              >
                {path.split('/').slice(-2).join('/')}
                <span className="history-remove" onClick={(e) => removeFromHistory(path, e)}>×</span>
              </span>
            ))}
          </div>
        )}
      </header>
      )}

      <div className={`main ${isEditing ? 'editing-layout' : ''} ${isFullscreen ? 'fullscreen-layout' : ''}`}>
        {/* File List Sidebar */}
        {!isEditing && !isFullscreen && (
        <aside className="sidebar file-list">
          <h2>文件列表</h2>
          {Object.keys(groupedFiles).length === 0 ? (
            <p className="hint">输入路径后加载文件</p>
          ) : (
            Object.entries(groupedFiles).map(([dir, dirFiles]) => (
              <div key={dir} className="file-group">
                <div className="dir-name">{dir}</div>
                {dirFiles.map(file => (
                  <div
                    key={file.path}
                    className={`file-item ${selectedFile === file.path ? 'active' : ''}`}
                    onClick={() => loadFile(file)}
                  >
                    {file.name}
                  </div>
                ))}
              </div>
            ))
          )}
        </aside>
        )}

        {/* Content Area */}
        <main className={`content ${isEditing ? 'editing-mode' : ''}`}>
          {content ? (
            <>
              <div className="floating-controls">
                <button
                  className="mode-btn"
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  title={isFullscreen ? '退出全屏（Esc）' : '全屏显示'}
                >
                  {isFullscreen ? '⤢ 退出全屏' : '⤢ 全屏'}
                </button>
                <button
                  className="mode-btn"
                  onClick={() => setIsEditing(!isEditing)}
                  title={isEditing ? '退出编辑' : '编辑文档'}
                >
                  {isEditing ? '✓ 完成' : '✎ 编辑'}
                </button>
              </div>

              {isEditing ? (
                <div className={`editor-container ${isResizing ? 'resizing' : ''}`} ref={containerRef}>
                  <div className="editor-pane" style={{ width: `${editorWidth}%` }}>
                    <div className="pane-header">编辑器</div>
                    <div className="vditor-host" ref={vditorHostRef} />
                  </div>
                  <div className="resizer" onMouseDown={handleResizeStart} />
                  <div className="preview-pane" style={{ width: `${100 - editorWidth}%` }}>
                    <div className="pane-header">预览</div>
                    <article className="markdown-body">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        rehypePlugins={[rehypeRaw]}
                        components={{
                          h1: (props) => <HeadingRenderer level={1} {...props} />,
                          h2: (props) => <HeadingRenderer level={2} {...props} />,
                          h3: (props) => <HeadingRenderer level={3} {...props} />,
                          h4: (props) => <HeadingRenderer level={4} {...props} />,
                          h5: (props) => <HeadingRenderer level={5} {...props} />,
                          h6: (props) => <HeadingRenderer level={6} {...props} />,
                          code({ node, inline, className, children, ...props }) {
                            const match = /language-(\w+)/.exec(className || '');
                            return !inline && match ? (
                              <SyntaxHighlighter
                                style={oneDark}
                                language={match[1]}
                                PreTag="div"
                                {...props}
                              >
                                {String(children).replace(/\n$/, '')}
                              </SyntaxHighlighter>
                            ) : (
                              <code className={className} {...props}>
                                {children}
                              </code>
                            );
                          }
                        }}
                      >
                        {content}
                      </ReactMarkdown>
                    </article>
                  </div>
                </div>
              ) : (
                <article className="markdown-body">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeRaw]}
                      components={{
                        h1: (props) => <HeadingRenderer level={1} {...props} />,
                        h2: (props) => <HeadingRenderer level={2} {...props} />,
                        h3: (props) => <HeadingRenderer level={3} {...props} />,
                        h4: (props) => <HeadingRenderer level={4} {...props} />,
                        h5: (props) => <HeadingRenderer level={5} {...props} />,
                        h6: (props) => <HeadingRenderer level={6} {...props} />,
                        code({ node, inline, className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          return !inline && match ? (
                            <SyntaxHighlighter
                              style={oneDark}
                              language={match[1]}
                              PreTag="div"
                              {...props}
                            >
                              {String(children).replace(/\n$/, '')}
                            </SyntaxHighlighter>
                          ) : (
                            <code className={className} {...props}>
                              {children}
                            </code>
                          );
                        }
                      }}
                    >
                      {content}
                    </ReactMarkdown>
                  </article>
              )}
            </>
          ) : (
            <div
              className={`drop-zone ${isDragging ? 'dragging' : ''}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="drop-icon">📄</div>
              <div className="drop-text">拖拽 .md 文件到此处</div>
              <div className="drop-hint">或从左侧文件列表选择</div>
            </div>
          )}
        </main>

        {/* TOC Sidebar */}
        {!isEditing && (
        <aside className="sidebar toc">
          <h2>目录大纲</h2>
          {toc.length === 0 ? (
            <p className="hint">暂无目录</p>
          ) : (
            <nav>
              {toc.map((item, index) => (
                <div
                  key={index}
                  className={`toc-item level-${item.level}`}
                  onClick={() => scrollToHeading(item.id)}
                >
                  {item.text}
                </div>
              ))}
            </nav>
          )}
        </aside>
        )}
      </div>
    </div>
  );
}

export default App;
