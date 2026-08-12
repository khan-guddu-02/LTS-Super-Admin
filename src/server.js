import dotenv from 'dotenv'

dotenv.config();

import app from "./app.js";
import connectDb from "./config/db/db.js";



const PORT = process.env.PORT || 8080;

connectDb()
  .then(() => {
    console.log("db connected successfully");
    app.listen(PORT, () => {
      console.log(`server listen on port number ${PORT}`);
    });
  })
  .catch((error) => {
    console.log("db connecting Error", error);
  });
