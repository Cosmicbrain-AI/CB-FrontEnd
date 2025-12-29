import type { RobotSpec } from "@shared/marketplace";

// Canonical robot catalog for Phase I.
// In Phase II this becomes DB-driven and/or comes from the simulation/IK stack.
export const ROBOTS: RobotSpec[] = [
  // Unitree G1 (primary featured robot for demos/training)
  { id: "g1", name: "Unitree G1", thumbnailKey: "Warehouse_robot_on_wheels_7ded1ae9", dof: 7 },

  { id: "ur5e", name: "UR5e", thumbnailKey: "Robot_assembling_PCB_electronics_de1d7aac", dof: 6 },
  { id: "franka", name: "Franka Panda", thumbnailKey: "Robot_cutting_onions_chef_7f1761b6", dof: 7 },
  { id: "kuka", name: "KUKA KR3", thumbnailKey: "Warehouse_robot_on_wheels_7ded1ae9", dof: 6 },
  { id: "fetch", name: "Fetch Mobile Manipulator", thumbnailKey: "Robot_cleaning_floor_home_efd3621f", dof: 7 },

  // A few additional common research platforms (keep list expandable)
  { id: "panda", name: "Franka Panda (alias)", thumbnailKey: "Robot_cutting_onions_chef_7f1761b6", dof: 7 },
  { id: "iiwa", name: "KUKA iiwa", thumbnailKey: "Robot_assembling_PCB_electronics_de1d7aac", dof: 7 },
  { id: "xarm7", name: "xArm 7", thumbnailKey: "Robot_assembling_PCB_electronics_de1d7aac", dof: 7 },
  { id: "sawyer", name: "Rethink Sawyer", thumbnailKey: "Robot_cleaning_floor_home_efd3621f", dof: 7 },
  { id: "kinova_gen3", name: "Kinova Gen3", thumbnailKey: "Robot_cleaning_floor_home_efd3621f", dof: 7 },
  { id: "aloha", name: "ALOHA (bimanual)", thumbnailKey: "Warehouse_robot_on_wheels_7ded1ae9", dof: 14 },
];
