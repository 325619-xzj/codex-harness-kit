// Pure delegation statistics; no host APIs are used.
function summarize(rows) {
  var result = {
    attempts: 0,
    received: 0,
    failed: 0,
    inputBytes: 0,
    outputBytes: 0,
    models: {}
  };

  if (!Array.isArray(rows)) {
    return result;
  }

  var models = result.models;

  function countModel(name) {
    if (Object.prototype.hasOwnProperty.call(models, name)) {
      models[name] = models[name] + 1;
    } else {
      Object.defineProperty(models, name, {
        value: 1,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  }

  function isByteCount(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  }

  var index;
  var row;

  for (index = 0; index < rows.length; index += 1) {
    row = rows[index];
    result.attempts += 1;

    if (row === null || typeof row !== 'object') {
      countModel('unknown');
      continue;
    }

    if (row.status === 'received') {
      result.received += 1;
    } else if (row.status === 'failed') {
      result.failed += 1;
    }

    if (isByteCount(row.inputBytes)) {
      result.inputBytes += row.inputBytes;
    }

    if (isByteCount(row.outputBytes)) {
      result.outputBytes += row.outputBytes;
    }

    if (typeof row.model === 'string' && row.model !== '') {
      countModel(row.model);
    } else {
      countModel('unknown');
    }
  }

  return result;
}
export {summarize};
