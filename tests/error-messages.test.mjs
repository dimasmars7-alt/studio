import assert from 'node:assert/strict';
import {errorMessage} from '../src/error-messages.js';

assert.match(errorMessage({status:401}),/Сессия истекла/);
assert.match(errorMessage({status:403}),/Недостаточно прав/);
assert.match(errorMessage({status:503}),/Сервер временно недоступен/);
assert.match(errorMessage({code:'SYNC_CONFLICT'}),/изменились на другом устройстве/);
assert.match(errorMessage(new TypeError('Failed to fetch')),/Нет подключения к интернету/);
assert.equal(errorMessage(new Error('Введите название проекта')),'Введите название проекта');
console.log('error message tests passed');
