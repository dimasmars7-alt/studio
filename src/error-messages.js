const networkMessages=/failed to fetch|networkerror|network request failed|load failed|econnreset|enotfound|offline/i;
const sessionMessages=/jwt|token.*expired|expired.*token|invalid.*token|not authenticated|unauthenticated/i;
const conflictMessages=/sync_conflict|conflict|версия данных изменилась/i;

export function errorMessage(error,fallback='Не удалось выполнить действие. Повторите попытку.'){
 const status=Number(error?.status||error?.response?.status||0),code=String(error?.code||'').toLowerCase(),raw=String(error?.message||error||'').trim();
 if(!raw&&typeof navigator!=='undefined'&&navigator.onLine===false)return 'Нет подключения к интернету. Данные сохраняются на устройстве и синхронизируются после восстановления связи.';
 if(status===401||sessionMessages.test(raw)||code.includes('auth'))return 'Сессия истекла. Войдите в аккаунт снова, чтобы продолжить.';
 if(status===403||/forbidden|permission denied|доступ запрещён/i.test(raw))return 'Недостаточно прав для этого действия. Обратитесь к владельцу организации.';
 if(code==='sync_conflict'||conflictMessages.test(raw))return 'Данные изменились на другом устройстве. Обновите страницу и повторите действие.';
 if(networkMessages.test(raw)||(typeof navigator!=='undefined'&&navigator.onLine===false))return 'Нет подключения к интернету. Данные сохранены на устройстве и будут отправлены после восстановления связи.';
 if(status===408||status===429||status>=500||code==='cloud_circuit_open')return 'Сервер временно недоступен. Данные сохранены локально. Повторите синхронизацию позже.';
 if(status===404)return 'Запрошенные данные не найдены. Обновите страницу и попробуйте снова.';
 if(raw)return raw;
 return fallback;
}
