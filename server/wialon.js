const axios = require('axios');
const env = require('dotenv');
const log = console.log;

env.config();

const WIALON_URL = process.env.WIALON_URL;

// WIALON API DOLE
const Login = async (token) => {
  //console.log(token);
  return await axios
    .post(`${WIALON_URL}token/login&params={"token":"${token}"}`)
    .then((response) => {
      const username = response.data.au;
      const resId = response.data.user.bact;
      const eid = response.data.eid;

      return { username: username, resId: resId, eid: eid };
    })
    .catch((error) => {
      console.error(error);
    });
};
const AllVehicles = async (eid) => {
  const unitiWialon = [];
  return await axios
    .post(
      `${WIALON_URL}core/search_items&params={"spec":{
      "itemsType":"avl_unit",            
      "propName":"",           
      "propValueMask":"*",              
      "sortType":""
       },
       "force":"0",                                   
       "flags":"17",                                                
       "from":"0",                                                
       "to":"0"}&sid=${eid}`
    )
    .then((response) => {
      response.data.items.map((m) => {
        unitiWialon.push({ id: m.id, name: m.nm, image: m.uri });
      });
      return unitiWialon;
    })
    .catch((error) => {
      console.error(error);
    });
};
const AllDrivers = async (eid) => {
  const driversWialon = [];
  return await axios
    .post(
      `${WIALON_URL}core/search_items&params={"spec":{
      "itemsType":"avl_resource",            
      "propName":"sys_name",           
      "propValueMask":"*",              
      "sortType":"sys_name"
       },
       "force":"1",                                   
       "flags":"257",                                                
       "from":"0",                                                
       "to":"0"}&sid=${eid}`
    )
    .then((response) => {
      response.data.items.forEach((m) => {
        if (m.drvrs) {
          Object.values(m.drvrs).forEach((drv) => {
            driversWialon.push({
              id: drv.id,
              name: drv.n,
              rfd: drv.c,
              unit_id: drv.pu, // povezano vozilo
            });
          });
        }
      });
      return driversWialon;
    })
    .catch((error) => {
      console.error(error);
      return [];
    });
};
const MainReport = async (eid) => {
  console.log(eid);
  //{"spec":{"itemsType":"avl_resource","propName":"","propValueMask":"*","sortType":"","propType":"","or_logic":false},"force":1,"flags":8193,"from":0,"to":0}
  return await axios
    .post(
      `${WIALON_URL}core/search_items&params={"spec":{
      "itemsType":"avl_resource",            
      "propName":"",           
      "propValueMask":"*",              
      "sortType":"",
      "propType":"",
      "or_logic":false
       },
       "force":"1",                                   
       "flags":"8193",                                                
       "from":"0",                                                
       "to":"0"}&sid=${eid}`
    )
    .then((response) => {
      //return response.data;
      let isplativostVozilaId = null;
      for (const item of response.data.items) {
        if (item.rep) {
          for (const repKey in item.rep) {
            if (item.rep[repKey].n === '3. Evidencija radnog vremena') {
              isplativostVozilaId = item.rep[repKey].id;
              break;
            }
          }
        }
        if (isplativostVozilaId !== null) break;
      }
      return isplativostVozilaId;
    })
    .catch((error) => {
      console.error(error);
    });
};
const Report = async (
  eid,
  resId,
  idReport,
  vehicleID,
  testVremeOd,
  testVremeDo
) => {
  //{"reportResourceId":26627851,"reportTemplateId":1,"reportObjectId":17719771,"reportObjectSecId":0,"interval":{"from":1675206000,"to":1677711599,"flags":0}}
  // reportTemplateId":10 isplativost vozila
  //log(eid, resId, vehicleID, testVremeOd, testVremeDo);
  // const instance = axios.create({
  //   timeout: 20000, // Specify the timeout in milliseconds (e.g., 10 seconds)
  // });
  try {
    const response = await axios.post(
      `${WIALON_URL}report/exec_report&params={"reportResourceId":${resId},"reportTemplateId":${idReport},"reportObjectId":${vehicleID},"reportObjectSecId":0,"interval":{"from":${testVremeOd},"to":${testVremeDo},"flags":0}}&sid=${eid}`,
      null
    );
    if (!response.data.reportResult) {
      console.error(
        `Report for vehicle ID ${vehicleID} returned empty data. Skipping further processing.`
      );
      return null;
    }
    // Proceed with processing the report
    let IndexStart = 0;
    let IndexEnd = 0;

    if (
      response.data.reportResult.tables &&
      response.data.reportResult.tables[0] &&
      response.data.reportResult.tables[0].rows
    ) {
      IndexStart = IndexStart;
      IndexEnd = response.data.reportResult.tables[0].rows;
    } else {
      console.error('Nema podataka u reportResult.tables[0].rows');
      return null;
    }

    return {
      indexStart: IndexStart,
      indexEnd: IndexEnd,
    };
  } catch (error) {
    console.error(
      `Error fetching report for vehicle ID ${vehicleID}:`,
      error.response ? error.response.data : error.message
    );
    console.error(`Error fetching report for vehicle ID ${vehicleID}:`);
    return null;
  }
};
const getReportInfo = async (eid, indexStart, indexEnd) => {
  //{"tableIndex":1,"indexFrom":0,"indexTo":5} //punjenje goriva
  return await axios
    .post(
      `${WIALON_URL}report/get_result_rows&params={"tableIndex":${indexStart},"indexFrom":0,"indexTo":${indexEnd}}&sid=${eid}`
    )
    .then((response) => {
      return response.data;
    })
    .catch((error) => {
      console.error(error);
    });
};

module.exports = {
  Login,
  AllVehicles,
  AllDrivers,
  MainReport,
  Report,
  getReportInfo,
};
