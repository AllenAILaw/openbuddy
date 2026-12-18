// 零依赖的 multipart/form-data 解析中间件，兼容 multer 的 upload.any() 接口：
// 解析后 req.body 为普通字段，req.files 为 [{fieldname, originalname, encoding, mimetype, path, size, destination, filename}]
import fs from 'node:fs';
import path from 'node:path';

function parseHeaderValue(value) {
  // 提取 name / filename / filename*（RFC 5987）
  const out = {};
  const re = /([a-zA-Z0-9*_-]+)=(?:"([^"]*)"|([^;]*))/g;
  let m;
  while ((m = re.exec(value))) {
    const key = m[1].toLowerCase();
    let v = m[2] !== undefined ? m[2] : (m[3] || '').trim();
    if (key === 'filename*') {
      const mm = /^([^']*)'[^']*'(.*)$/.exec(v);
      if (mm) { try { out.filename = decodeURIComponent(mm[2]); } catch { out.filename = mm[2]; } }
    } else if (key === 'filename') {
      if (out.filename === undefined) out.filename = v;
    } else {
      out[key] = v;
    }
  }
  return out;
}

export function createUploader({ uploadDir, filename, limits = {} }) {
  const maxFileSize = limits.fileSize || 500 * 1024 * 1024;
  const maxFiles = limits.files || 30;
  return {
    any() {
      return (req, res, next) => {
        const ct = req.headers['content-type'] || '';
        const bm = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ct);
        if (!ct.toLowerCase().startsWith('multipart/form-data') || !bm) {
          req.body = req.body || {};
          req.files = [];
          return next();
        }
        const boundary = Buffer.from('--' + (bm[1] || bm[2]).trim());
        const delim = Buffer.concat([Buffer.from('\r\n'), boundary]);
        req.body = req.body && typeof req.body === 'object' ? req.body : {};
        req.files = [];

        let state = 'preamble'; // preamble | afterBoundary | headers | body | done
        let buf = Buffer.alloc(0);
        let current = null; // {headers, field, file, stream, size}
        let finished = false;
        let fileCount = 0;
        let totalBytes = 0;
        let pendingStreams = 0;
        let ended = false;
        let nextCalled = false;
        const callNext = () => { if (nextCalled || !ended || pendingStreams > 0 || current) return; nextCalled = true; finished = true; next(); };
        const MAX_TOTAL = 1024 * 1024 * 1024;

        const fail = (err) => {
          if (finished) return;
          finished = true;
          try { current?.stream?.destroy(); } catch {}
          next(err);
        };

        function beginPart(partHeaders) {
          const dispatch = parseHeaderValue(partHeaders['content-disposition'] || '');
          const fieldname = dispatch.name || '';
          const isFile = dispatch.filename !== undefined;
          if (isFile) {
            if (++fileCount > maxFiles) { fail(new Error('文件数量超出限制')); return; }
            let safeOrig = dispatch.filename || 'file';
            safeOrig = path.basename(safeOrig.replace(/\\/g, '/'));
            let savedName;
            try { savedName = filename({ originalname: safeOrig, mimetype: partHeaders['content-type'] || 'application/octet-stream' }); }
            catch (e) { fail(e); return; }
            const dest = path.join(uploadDir, savedName);
            const stream = fs.createWriteStream(dest);
            const file = {
              fieldname, originalname: safeOrig, encoding: '7bit',
              mimetype: partHeaders['content-type'] || 'application/octet-stream',
              destination: uploadDir, filename: savedName, path: dest, size: 0,
            };
            current = { isFile: true, data: Buffer.alloc(0), stream, file, complete: false };
            stream.on('error', fail);
            pendingStreams++;
            stream.on('finish', () => { pendingStreams--; callNext(); });
            req.files.push(file);
          } else {
            current = { isFile: false, data: Buffer.alloc(0), fieldname, complete: false };
          }
        }

        function writePart(chunk) {
          if (!current) return;
          if (current.isFile) {
            current.file.size += chunk.length;
            if (current.file.size > maxFileSize) { fail(new Error('文件大小超出限制')); return; }
            const ok = current.stream.write(chunk);
            if (!ok) { /* 背压：暂停请求，等待 drain */ req.pause(); current.stream.once('drain', () => req.resume()); }
          } else {
            current.data = Buffer.concat([current.data, chunk]);
          }
        }

        function finishPart() {
          if (!current) return;
          const c = current;
          current = null;
          if (c.isFile) {
            c.stream.end(() => {});
          } else {
            const val = c.data.toString('utf8');
            if (req.body[c.fieldname] !== undefined) {
              req.body[c.fieldname] = Array.isArray(req.body[c.fieldname]) ? [...req.body[c.fieldname], val] : [req.body[c.fieldname], val];
            } else req.body[c.fieldname] = val;
          }
        }

        function feed(chunk) {
          buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
          let again = true;
          while (again && !finished) {
            again = false;
            if (state === 'preamble') {
              const idx = buf.indexOf(boundary);
              if (idx === -1) { buf = buf.subarray(Math.max(0, buf.length - boundary.length)); return; }
              buf = buf.subarray(idx + boundary.length);
              state = 'afterBoundary';
              again = true;
            } else if (state === 'afterBoundary') {
              if (buf.length < 2) return;
              if (buf[0] === 0x2d && buf[1] === 0x2d) { state = 'done'; buf = Buffer.alloc(0); return; }
              if (buf[0] === 0x0d && buf[1] === 0x0a) { buf = buf.subarray(2); state = 'headers'; again = true; }
              else {
                const nl = buf.indexOf('\r\n');
                if (nl === -1) return;
                buf = buf.subarray(nl + 2); again = true;
              }
            } else if (state === 'headers') {
              const idx = buf.indexOf('\r\n\r\n');
              if (idx === -1) return;
              const raw = buf.subarray(0, idx).toString('utf8');
              buf = buf.subarray(idx + 4);
              const headers = {};
              for (const line of raw.split('\r\n')) {
                const i = line.indexOf(':');
                if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
              }
              beginPart(headers);
              state = 'body';
              again = true;
            } else if (state === 'body') {
              // 查找 \r\n--boundary；上一块末尾需保留 delim.length-1 字节避免截断分隔符
              const idx = buf.indexOf(delim);
              if (idx !== -1) {
                const body = buf.subarray(0, idx);
                if (body.length) writePart(body);
                finishPart();
                buf = buf.subarray(idx + delim.length);
                state = 'afterBoundary';
                again = true;
              } else {
                const keep = delim.length - 1;
                if (buf.length > keep) {
                  const chunkOut = buf.subarray(0, buf.length - keep);
                  writePart(chunkOut);
                  buf = buf.subarray(buf.length - keep);
                }
                return;
              }
            } else { buf = Buffer.alloc(0); return; }
          }
        }

        const onDone = () => {
          if (finished) return;
          if (current) {
            const c = current;
            current = null;
            if (c.isFile) { c.stream.end(); } else {
              const val = c.data.toString('utf8');
              if (req.body[c.fieldname] !== undefined) {
                req.body[c.fieldname] = Array.isArray(req.body[c.fieldname]) ? [...req.body[c.fieldname], val] : [req.body[c.fieldname], val];
              } else req.body[c.fieldname] = val;
            }
          }
          if (state !== 'done' && state !== 'preamble') {
            // 兼容客户端未发送结束分隔符的情况
            if (buf.length && current === null && state === 'body') { /* 已处理 */ }
          }
          ended = true;
          callNext();
        };

        req.on('data', (chunk) => {
          if (finished) return;
          totalBytes += chunk.length;
          if (totalBytes > MAX_TOTAL) { fail(new Error('请求体过大')); return; }
          try { feed(chunk); } catch (e) { fail(e); }
        });
        req.on('end', onDone);
        req.on('error', fail);
        req.on('aborted', () => fail(new Error('上传被中断')));
      };
    },
  };
}
export default createUploader;
