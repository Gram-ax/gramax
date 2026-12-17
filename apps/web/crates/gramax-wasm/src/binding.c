#include <emscripten/emscripten.h>

EM_JS(int, _em_lfs_http_init, (const char *url, size_t buf_size, const char *method, const char *access_token), {
  const urlString = UTF8ToString(url);
  const methodString = UTF8ToString(method);
  const accessTokenString = UTF8ToString(access_token);
  return Module.em_lfs_http_init(urlString, buf_size, methodString, accessTokenString);
});

EM_ASYNC_JS(int, _em_http_read, (int connId, const char *ptr, size_t len), {
  return await Module.em_http_read(connId, ptr, len);
});

EM_JS(void, _em_lfs_http_set_header, (int connId, const char *header, const char *value), {
  const headerString = UTF8ToString(header);
  const valueString = UTF8ToString(value);
  Module.em_lfs_http_set_header(connId, headerString, valueString);
});

EM_JS(void, _em_lfs_http_upload_start, (int connId, const char *body, size_t len), {
  Module.em_lfs_http_upload_start(connId, new Uint8Array(wasmMemory.buffer, body >>> 0, len >>> 0).slice());
});

EM_ASYNC_JS(int, _em_lfs_http_upload_wait, (int connId), {
  return await Module.em_lfs_http_upload_wait(connId);
});

EM_JS(double, _em_lfs_http_upload_sent, (int connId), {
  return Module.em_lfs_http_upload_sent(connId);
});

EM_JS(int, _em_http_write,(int connId, const char *ptr, size_t len), {
  return Module.em_http_write(connId, ptr, len);
});

EM_JS(int, _em_http_free, (int connId), {
  return Module.em_http_free(connId);
});

int em_lfs_http_init(const char *url, size_t buf_size, const char *method, const char *access_token) {
  return _em_lfs_http_init(url, buf_size, method, access_token);
}

void em_lfs_http_set_header(int connId, const char *header, const char *value) {
  _em_lfs_http_set_header(connId, header, value);
}

void em_lfs_http_upload_start(int connId, const char *body, size_t len) {
  _em_lfs_http_upload_start(connId, body, len);
}

int em_lfs_http_upload_wait(int connId) {
  return _em_lfs_http_upload_wait(connId);
}

double em_lfs_http_upload_sent(int connId) {
  return _em_lfs_http_upload_sent(connId);
}

int em_http_read(int connId, const char *ptr, size_t len) {
  return _em_http_read(connId, ptr, len);
}

int em_http_write(int connId, const char *ptr, size_t len) {
  return _em_http_write(connId, ptr, len);
}

void em_http_free(int connId) {
  _em_http_free(connId);
}

// libgit2's options (git_libgit2_opts) set this flag of its HTTP transport, which the wasm build replaces with its own:
// without the definition the module does not link once anything sets an option.
#include <stdbool.h>
bool git_http__expect_continue = false;
