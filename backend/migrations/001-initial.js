const { tables, indexes } = require('../models/schema-v1');
module.exports = {
  version: '001-initial',
  async up(sequelize) {
    const qi = sequelize.getQueryInterface();
    for (const [name, fields] of Object.entries(tables)) {
      await qi.createTable(name, fields, { engine: 'InnoDB', charset: 'utf8mb4' });
      for (const columns of indexes[name] || []) await qi.addIndex(name, columns);
    }
    // An active row must refer to the same emergency and ambulance as its assignment.
    await sequelize.query('ALTER TABLE dispatch_assignments ADD UNIQUE KEY assignment_identity (id, emergency_id, ambulance_id)');
    await sequelize.query('ALTER TABLE active_dispatches ADD CONSTRAINT active_assignment_identity FOREIGN KEY (assignment_id, emergency_id, ambulance_id) REFERENCES dispatch_assignments (id, emergency_id, ambulance_id)');
  }
};
