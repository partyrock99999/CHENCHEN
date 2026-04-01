import { LEGAL_TIME_LIMITS, CWA_API_KEY } from '../data/constants';

/**
 * 將 Date 物件格式化為 ISO 格式的日期字串 (YYYY-MM-DDTHH:mm)
 */
export const formatInputDateTime = (date) => {
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

/**
 * 將 ISO 日期字串格式化為中華民國時間格式
 */
export const formatROCDateTime = (isoString) => {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  
  const rocYear = d.getFullYear() - 1911;
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  
  return `${rocYear}年${month}月${day}日 ${hours}:${minutes}`;
};

/**
 * 從中央氣象署 API 獲取官方日出日落時間 (A-B0062-001)
 * 考慮到學長您在台北分局實務需求，此功能需網路連線
 */
export const fetchSunTimesFromCWA = async (dateTimeStr, countyName) => {
  if (!dateTimeStr || !countyName || !CWA_API_KEY) return null;

  try {
    const arrestDate = new Date(dateTimeStr);
    const todayStr = arrestDate.toISOString().split('T')[0];

    // 計算明天日期字串 (用於抓取隔日日出)
    const tomorrow = new Date(arrestDate);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    // 氣象署 API：日出日沒時刻資料集 (A-B0062-001)
    // 正確參數名稱為 CountyName（非 locationName）
    const encodedCounty = encodeURIComponent(countyName);
    const dayAfterTomorrow = new Date(tomorrow);
    dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 1);
    const dayAfterTomorrowStr = dayAfterTomorrow.toISOString().split('T')[0];
    const url = `https://opendata.cwa.gov.tw/api/v1/rest/datastore/A-B0062-001?Authorization=${CWA_API_KEY}&format=JSON&CountyName=${encodedCounty}&timeFrom=${todayStr}&timeTo=${dayAfterTomorrowStr}`;

    const response = await fetch(url);
    const result = await response.json();

    if (result.success === "true") {
      // 相容不同版本的回傳結構
      const locationArr =
        result.records?.location ||
        result.records?.locations?.location ||
        [];

      if (locationArr.length === 0) return null;
      const location = locationArr[0];

      // 找當天與隔天的記錄（相容 dataTime 或 Date 欄位）
      const getDate = (r) => r.Date || r.dataTime || '';
      const todayRecord    = location.time?.find(t => getDate(t) === todayStr);
      const tomorrowRecord = location.time?.find(t => getDate(t) === tomorrowStr);

      if (todayRecord && tomorrowRecord) {
        // 相容英文欄位名 (SunSetTime/SunRiseTime) 與中文欄位名 (日沒時刻/日出時刻)
        const getParam = (record, enName, zhName) => {
          if (record[enName]) return record[enName];
          return record.parameter?.find(
            p => p.parameterName === enName || p.parameterName === zhName
          )?.parameterValue;
        };

        const sunsetHM  = getParam(todayRecord,    'SunSetTime',  '日沒時刻');
        const sunriseHM = getParam(tomorrowRecord, 'SunRiseTime', '日出時刻');

        if (!sunsetHM || !sunriseHM) return null;

        const sunsetFull  = new Date(`${todayStr}T${sunsetHM}:00`);
        const sunriseFull = new Date(`${tomorrowStr}T${sunriseHM}:00`);

        return {
          sunset:        sunsetHM,
          sunrise:       sunriseHM,
          sunsetTime:    formatInputDateTime(sunsetFull),
          sunriseTime:   formatInputDateTime(sunriseFull),
          sunriseDisplay: formatROCDateTime(formatInputDateTime(sunriseFull))
        };
      }
    }
    return null;
  } catch (error) {
    console.error("氣象署 API 連線失敗，請檢查網路:", error);
    return null;
  }
};

/**
 * 計算法定障礙事由總時間
 */
export const calculateTotalObstacleTime = (obstacles = []) => {
  const totalMinutes = obstacles.reduce((sum, o) => {
    const h = parseInt(o.hours || 0);
    const m = parseInt(o.minutes || 0);
    return sum + (h * 60 + m);
  }, 0);

  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
    totalMinutes: totalMinutes
  };
};

/**
 * 計算最終解送 Deadline [cite: 2026-03-27]
 */
export const calculateDeadline = (arrestDateTime, obstacleTotalMinutes, isWanted) => {
  if (!arrestDateTime) return null;
  
  const arrest = new Date(arrestDateTime);
  if (isNaN(arrest.getTime())) return null;

  // 判定基準時數 (一般 16hr / 通緝 24hr)
  const isWantedBool = String(isWanted) === 'true';
  const baseMinutes = isWantedBool ? LEGAL_TIME_LIMITS.WANTED : LEGAL_TIME_LIMITS.NORMAL;
  
  const deadlineMinutes = baseMinutes + obstacleTotalMinutes;
  const deadline = new Date(arrest.getTime() + deadlineMinutes * 60000);
  
  return {
    deadline: deadline,
    formatted: formatROCDateTime(deadline.toISOString())
  };
};