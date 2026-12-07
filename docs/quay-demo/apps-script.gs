/* Deploy as the Drive owner's account. SECRET belongs in Script Properties. */
function jsonResult(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function secretMatches(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' || !expected) return false;
  // Fixed-length digests avoid a prefix or length-dependent comparison of the secret.
  var a = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, actual, Utilities.Charset.UTF_8);
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, expected, Utilities.Charset.UTF_8);
  var difference = 0;
  for (var i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function folderName(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160) throw new Error('Invalid name');
  return value.trim().replace(/[\\/\x00-\x1f\x7f]/g, '_');
}

function childFolder(parent, name) {
  var folders = parent.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : parent.createFolder(name);
}

function demoRoot() {
  var properties = PropertiesService.getScriptProperties();
  var id = properties.getProperty('ROOT_FOLDER_ID');
  if (!id) throw new Error('Root missing');
  var root = DriveApp.getFolderById(id);
  if (root.isTrashed()) throw new Error('Root is trashed');
  return root;
}

function insideRoot(file, rootId) {
  var parents = file.getParents();
  while (parents.hasNext()) {
    var folder = parents.next();
    // Expected path is root/person/word; bounded traversal also rejects malformed ancestry.
    for (var depth = 0; depth < 20; depth++) {
      if (folder.getId() === rootId) return true;
      var next = folder.getParents();
      if (!next.hasNext()) break;
      folder = next.next();
    }
  }
  return false;
}

function doPost(e) {
  var lock;
  try {
    var body = JSON.parse(e.postData.contents);
    if (!body || !secretMatches(body.secret, PropertiesService.getScriptProperties().getProperty('SECRET'))) return jsonResult({ok: false});
    if (body.action === 'sample') {
      if (!Number.isInteger(body.index) || body.index < 1 || body.index > 3) throw new Error('Invalid index');
      var sampleWord = folderName(body.word);
      var sampleFolders = demoRoot().getFoldersByName('_Video mẫu');
      if (!sampleFolders.hasNext()) return jsonResult({ok: false, missing: true});
      var wordFolders = sampleFolders.next().getFoldersByName(sampleWord);
      if (!wordFolders.hasNext()) return jsonResult({ok: false, missing: true});
      var sampleFiles = wordFolders.next().getFiles();
      while (sampleFiles.hasNext()) {
        var sample = sampleFiles.next();
        if (sample.getName().indexOf(body.index + '.') === 0) {
          return jsonResult({ok: true, mimeType: sample.getMimeType(), data: Utilities.base64Encode(sample.getBlob().getBytes())});
        }
      }
      return jsonResult({ok: false, missing: true});
    }
    if (body.action === 'save') {
      var person = folderName(body.person), word = folderName(body.word), name = folderName(body.name);
      if (body.mimeType !== 'video/webm' && body.mimeType !== 'video/mp4') throw new Error('Invalid MIME');
      if (typeof body.data !== 'string' || body.data.length > 11184812 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) throw new Error('Invalid video');
      var bytes = Utilities.base64Decode(body.data);
      if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('Invalid size');
      lock = LockService.getScriptLock();
      lock.waitLock(30000);
      var destination = childFolder(childFolder(demoRoot(), person), word);
      var file = destination.createFile(Utilities.newBlob(bytes, body.mimeType, name));
      return jsonResult({ok: true, id: file.getId()});
    }
    if (body.action === 'trash' || body.action === 'get') {
      if (typeof body.id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(body.id)) throw new Error('Invalid id');
      var target = DriveApp.getFileById(body.id);
      if (!insideRoot(target, demoRoot().getId())) throw new Error('Outside demo folder');
      if (body.action === 'get') {
        if (target.isTrashed()) throw new Error('Trashed file');
        return jsonResult({ok: true, mimeType: target.getMimeType(), data: Utilities.base64Encode(target.getBlob().getBytes())});
      }
      target.setTrashed(true);
      return jsonResult({ok: true});
    }
    return jsonResult({ok: false});
  } catch (_) {
    return jsonResult({ok: false});
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}
