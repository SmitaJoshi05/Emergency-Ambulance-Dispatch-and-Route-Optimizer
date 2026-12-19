const bcrypt = require('bcryptjs');
const { sequelize, models } = require('../models');
(async () => {
  const password = process.env.DEMO_ADMIN_PASSWORD;
  if (process.env.NODE_ENV === 'production' || !password || password.length < 12 || Buffer.byteLength(password,'utf8') > 72) throw new Error('Development only: set DEMO_ADMIN_PASSWORD (12+ characters)');
  await sequelize.transaction(async transaction => {
    const options = { transaction };
    const user = async (role) => (await models.users.findOrCreate({
      where: {email: role + '@demo.invalid'},
      defaults: {name: 'Demo ' + role, password: await bcrypt.hash(password, 12), role}, ...options
    }))[0];
    await user('admin'); await user('dispatcher'); const staff=await user('hospital_staff');
    const driver = await user('driver');
    await models.ambulances.findOrCreate({where:{vehicle_number:'DEMO-001'},defaults:{driver_id:driver.id},...options});
    const [hospital] = await models.hospitals.findOrCreate({where:{name:'Demo Hospital'},...options});
    await models.hospital_staff_assignments.findOrCreate({where:{user_id:staff.id},defaults:{hospital_id:hospital.id},...options});
    await models.hospital_capacity.findOrCreate({where:{hospital_id:hospital.id},...options});
  });
  console.log('Demo seed completed; existing accounts were not overwritten');
})().catch(e => { console.error('Seed failed:', e.original?.code || e.message); process.exitCode=1; }).finally(() => sequelize.close());
